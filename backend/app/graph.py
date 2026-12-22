"""LangGraph workflow:
START -> extract_fields -> validate_fields -> analyze_causes -> find_evidence_gaps -> recommend_capa -> END
Each API endpoint runs the graph with a `stage`, so every step executes as a graph node.
Human review is intentionally OUTSIDE the graph: the UI pauses after each stage and a person edits/accepts.
"""
import re
import uuid
from typing import Any, Literal, TypedDict

from langgraph.graph import END, START, StateGraph

from . import config, llm, prompts
from .schemas import FIELD_KEYS

NP = config.NOT_PROVIDED
CATEGORIES = ["Machine", "Method", "Manpower", "Material", "Measurement", "Environment"]


class RCAState(TypedDict, total=False):
    stage: str  # extract | analyze | gaps | capa | full
    text: str
    fields: dict
    method: str
    causes: list
    evidence_available: list
    missing_evidence: list
    field_meta: dict
    analysis: dict
    gaps: dict
    capa: list
    warnings: list
    steps: list


def _log(state, name):
    return state.get("steps", []) + [name]


def _ctx(state) -> str:
    f = state.get("fields", {})
    lines = [f"{k}: {f.get(k, NP)}" for k in FIELD_KEYS]
    return "INCIDENT FORM:\n" + "\n".join(lines) + "\n\nSOURCE TEXT:\n" + (state.get("text") or "")[: config.MAX_INPUT_CHARS]


def _s(v: Any) -> str:
    v = (v if isinstance(v, str) else str(v or "")).strip()
    return v if v and v.lower() not in {"n/a", "na", "none", "unknown", "null", "-"} else NP


def _list(v) -> list[str]:
    return [str(x).strip() for x in (v or []) if str(x).strip()]


# ---------------- nodes ----------------
def extract_node(state: RCAState) -> dict:
    data = llm.call_json(prompts.EXTRACT_SYSTEM, "INCIDENT TEXT:\n" + state["text"])
    fields = {k: _s(data.get(k)) for k in FIELD_KEYS}
    return {"fields": fields, "evidence_available": _list(data.get("evidence_available")),
            "missing_evidence": _list(data.get("missing_evidence")), "steps": _log(state, "extract")}


def validate_node(state: RCAState) -> dict:
    """Ground extracted values against the source so the model cannot invent identifiers."""
    text, fields, warnings = state["text"], dict(state["fields"]), list(state.get("warnings", []))
    meta = {}
    batch = fields.get("batch_reference", NP)
    if batch != NP:
        tokens = [t for t in re.split(r"[\s,;]+", batch) if len(t) > 2]
        if not tokens or not all(t.lower().strip(".()") in text.lower() for t in tokens):
            warnings.append(f"Batch reference '{batch}' was not found verbatim in the source and was cleared.")
            fields["batch_reference"] = NP
    date = fields.get("incident_date", NP)
    if date != NP and not re.search(r"\d", date):
        fields["incident_date"] = NP
    for k in FIELD_KEYS:
        v = fields[k]
        meta[k] = "missing" if v == NP else ("needs_review" if v.lower().startswith("not confirmed") else "ai")
    if fields["incident_description"] == NP:
        warnings.append("No incident description could be extracted. Check the source text.")
    return {"fields": fields, "field_meta": meta, "warnings": warnings, "steps": _log(state, "validate")}


def rca_node(state: RCAState) -> dict:
    method = state.get("method", "both")
    data = llm.call_json(prompts.ANALYZE_SYSTEM, f"Requested method: {method}\n\n" + _ctx(state), 3500)
    causes = []
    for c in data.get("causes", [])[:8]:
        cat = c.get("category") if c.get("category") in CATEGORIES else "Method"
        status = "Partially supported" if c.get("evidence_status") == "Partially supported" else "Unverified"
        causes.append({
            "uid": uuid.uuid4().hex[:10], "title": _s(c.get("title")), "category": cat,
            "reasoning": _s(c.get("reasoning")), "evidence_status": status,
            "evidence_required": _list(c.get("evidence_required")),
            "contributing_factor": bool(c.get("contributing_factor")),
            "decision": "pending", "confirmed": False,  # only a human can change these
        })
    whys = [{"level": i + 1, "question": _s(w.get("question")), "answer": _s(w.get("answer")),
             "evidence_needed": _s(w.get("evidence_needed"))} for i, w in enumerate(data.get("five_whys", [])[:6])]
    fish = {c: _list((data.get("fishbone") or {}).get(c)) for c in CATEGORIES} if data.get("fishbone") else {}
    if method == "five_whys":
        fish = {}
    if method == "fishbone":
        whys = []
    return {"analysis": {"method": method, "five_whys": whys, "fishbone": fish, "causes": causes,
                         "model_info": config.GROQ_MODEL},
            "causes": causes, "steps": _log(state, "rca")}


def gaps_node(state: RCAState) -> dict:
    causes = [c.get("title") for c in state.get("causes", [])]
    avail = state.get("evidence_available", [])
    user = _ctx(state) + f"\n\nCANDIDATE CAUSES: {causes}\nEVIDENCE ALREADY LISTED: {avail}"
    data = llm.call_json(prompts.GAPS_SYSTEM, user)

    def norm(items, kind):
        out = []
        for it in items or []:
            it = it if isinstance(it, dict) else {"description": str(it)}
            out.append({"uid": uuid.uuid4().hex[:10], "kind": kind, "description": _s(it.get("description")),
                        "source_reference": _s(it.get("source_reference")) if kind == "available" else "",
                        "linked_cause": (it.get("linked_cause") or "").strip(),
                        "why_needed": (it.get("why_needed") or "").strip(),
                        "verification_status": "Unverified"})
        return [o for o in out if o["description"] != NP]

    return {"gaps": {"available": norm(data.get("evidence_available"), "available"),
                     "missing": norm(data.get("evidence_missing"), "missing"),
                     "required": norm(data.get("evidence_required"), "required")},
            "steps": _log(state, "gaps")}


def capa_node(state: RCAState) -> dict:
    user = _ctx(state) + f"\n\nCANDIDATE CAUSES (all unverified): {state.get('causes', [])}" \
                         f"\nMISSING EVIDENCE: {state.get('missing_evidence', [])}"
    data = llm.call_json(prompts.CAPA_SYSTEM, user, 3500)
    types = {"containment", "corrective", "preventive", "effectiveness"}
    actions = []
    for a in data.get("actions", [])[:12]:
        t = a.get("action_type") if a.get("action_type") in types else "corrective"
        desc = _s(a.get("description"))
        cond = (a.get("conditional_on") or "").strip()
        if cond and t in {"corrective", "preventive"} and not desc.lower().startswith("if"):
            desc = f"If confirmed ({cond}): {desc}"
        actions.append({"uid": uuid.uuid4().hex[:10], "action_type": t, "description": desc,
                        "rationale": _s(a.get("rationale")), "owner_role": _s(a.get("owner_role")),
                        "verification_method": _s(a.get("verification_method")), "due_date": "",
                        "status": "Proposed", "ai_generated": True})  # AI can only propose
    return {"capa": actions, "steps": _log(state, "capa")}


# ---------------- routing ----------------
def route_start(state: RCAState) -> Literal["extract_fields", "analyze_causes", "find_evidence_gaps", "recommend_capa"]:
    return {"extract": "extract_fields", "full": "extract_fields", "analyze": "analyze_causes",
            "gaps": "find_evidence_gaps", "capa": "recommend_capa"}[state["stage"]]


def after_validate(state: RCAState):
    return "analyze_causes" if state["stage"] == "full" else END


def after_rca(state: RCAState):
    return "find_evidence_gaps" if state["stage"] == "full" else END


def after_gaps(state: RCAState):
    return "recommend_capa" if state["stage"] == "full" else END


def build_graph():
    g = StateGraph(RCAState)
    g.add_node("extract_fields", extract_node)
    g.add_node("validate_fields", validate_node)
    g.add_node("analyze_causes", rca_node)
    g.add_node("find_evidence_gaps", gaps_node)
    g.add_node("recommend_capa", capa_node)
    g.add_conditional_edges(START, route_start)
    g.add_edge("extract_fields", "validate_fields")
    g.add_conditional_edges("validate_fields", after_validate)
    g.add_conditional_edges("analyze_causes", after_rca)
    g.add_conditional_edges("find_evidence_gaps", after_gaps)
    g.add_edge("recommend_capa", END)
    return g.compile()


GRAPH = build_graph()


def run(stage: str, **state) -> dict:
    return GRAPH.invoke({"stage": stage, "warnings": [], "steps": [], **state})
