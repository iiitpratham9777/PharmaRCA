from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from . import config, graph, ingest, llm, models, service
from .db import Base, engine, get_db
from datetime import date
import re

from .schemas import (AgentIn, AnalyzeIn, CapaIn, ExtractOut, GapsIn, InvestigationIn, TextIn)

Base.metadata.create_all(bind=engine)
app = FastAPI(title="PharmaRCA AI", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])
API = "/api/v1"


def _run(stage: str, **state):
    try:
        return graph.run(stage, **state)
    except llm.LLMError as e:
        raise HTTPException(502, str(e))


@app.get(f"{API}/health")
def health(db: Session = Depends(get_db)):
    db.execute(models.Investigation.__table__.select().limit(1))
    return {"status": "ok", "llm_configured": bool(config.GROQ_API_KEY), "model": config.GROQ_MODEL}


@app.post(f"{API}/ingest")
async def ingest_source(source_type: str = Form(...), text: str = Form(""), file: UploadFile | None = File(None)):
    if source_type not in {"pdf", "text", "email"}:
        raise HTTPException(422, "source_type must be pdf, text or email")
    warnings: list[str] = []
    filename = ""
    try:
        if source_type == "pdf":
            if not file:
                raise HTTPException(422, "Attach a PDF file.")
            if not (file.filename or "").lower().endswith(".pdf"):
                raise HTTPException(415, "Only .pdf files are supported.")
            data = await file.read()
            if len(data) > 15 * 1024 * 1024:
                raise HTTPException(413, "PDF is larger than 15 MB.")
            body, warnings = ingest.from_pdf(data)
            filename = file.filename
        else:
            body = ingest.from_email(text) if source_type == "email" else text.strip()
    except ingest.IngestError as e:
        raise HTTPException(422, str(e))
    if len(body) < 10:
        raise HTTPException(422, "The incident text is too short to analyse.")
    body, w = ingest.clamp(body)
    return {"source_type": source_type, "filename": filename, "text": body, "char_count": len(body),
            "warnings": warnings + w}


@app.post(f"{API}/rca/extract", response_model=ExtractOut)
def extract(body: TextIn):
    s = _run("extract", text=body.text)
    return {"fields": s["fields"], "field_meta": s["field_meta"], "evidence_available": s["evidence_available"],
            "missing_evidence": s["missing_evidence"], "warnings": s["warnings"], "steps": s["steps"]}


@app.post(f"{API}/rca/analyze")
def analyze(body: AnalyzeIn):
    s = _run("analyze", fields=body.fields.model_dump(), method=body.method, text=body.source_text)
    return {**s["analysis"], "steps": s["steps"]}


@app.post(f"{API}/rca/evidence-gaps")
def evidence_gaps(body: GapsIn):
    s = _run("gaps", fields=body.fields.model_dump(), causes=body.causes, evidence_available=body.evidence_available,
             text=body.source_text)
    return {**s["gaps"], "steps": s["steps"]}


@app.post(f"{API}/capa/generate")
def capa(body: CapaIn):
    s = _run("capa", fields=body.fields.model_dump(), causes=body.causes, missing_evidence=body.evidence_missing)
    return {"actions": s["capa"], "steps": s["steps"]}


@app.post(f"{API}/investigations", status_code=201)
def create(body: InvestigationIn, db: Session = Depends(get_db)):
    return service.serialize(service.save(db, body))


@app.put(f"{API}/investigations/{{inv_id}}")
def update(inv_id: int, body: InvestigationIn, db: Session = Depends(get_db)):
    try:
        return service.serialize(service.save(db, body, inv_id))
    except LookupError:
        raise HTTPException(404, "Investigation not found")


@app.get(f"{API}/investigations")
def list_all(db: Session = Depends(get_db)):
    rows = db.query(models.Investigation).order_by(models.Investigation.updated_at.desc()).all()
    return [{"id": r.id, "code": r.code, "title": r.title, "status": r.status, "batch_reference": r.batch_reference,
             "process_equipment": r.process_equipment, "updated_at": r.updated_at.isoformat(),
             "capa_count": len(r.capas)} for r in rows]


@app.get(f"{API}/investigations/{{inv_id}}")
def get_one(inv_id: int, db: Session = Depends(get_db)):
    inv = db.get(models.Investigation, inv_id)
    if not inv:
        raise HTTPException(404, "Investigation not found")
    return service.serialize(inv)


@app.get(f"{API}/dashboard")
def dash(db: Session = Depends(get_db)):
    return service.dashboard(db)


@app.get(f"{API}/capas")
def all_capas(db: Session = Depends(get_db)):
    rows = db.query(models.CapaAction, models.Investigation).join(models.Investigation).all()
    return [{"investigation_id": i.id, "code": i.code, "title": i.title, "uid": c.uid, "action_type": c.action_type,
             "description": c.description, "owner_role": c.owner_role, "due_date": c.due_date, "status": c.status}
            for c, i in rows]


@app.post(f"{API}/agent/run")
def run_agent(body: AgentIn, db: Session = Depends(get_db)):
    text = body.text.strip()
    if body.action != "duplicate_detection" and len(text) < 10:
        raise HTTPException(422, "The agent text is too short.")

    if body.action == "autonomous_pipeline":
        s = _run("full", text=text)
        return {
            "agent": "PharmaRCA Autonomous Agent",
            "action": body.action,
            "summary": "Incident extracted, RCA drafts generated, evidence gaps mapped, and CAPA proposals created.",
            "data": s,
        }

    if body.action == "smart_extraction":
        s = _run("extract", text=text)
        return {"agent": "Smart Extraction Agent", "action": body.action,
                "summary": "Source facts extracted with provenance and missing fields marked.",
                "data": {"fields": s["fields"], "field_meta": s["field_meta"],
                         "missing_evidence": s["missing_evidence"], "warnings": s["warnings"], "steps": s["steps"]}}

    if body.action == "duplicate_detection":
        rows = db.query(models.Investigation).all()
        needle = text.lower()
        matches = []
        for inv in rows:
            haystack = f"{inv.title} {inv.incident_description} {inv.process_equipment} {inv.batch_reference}".lower()
            overlap = len(set(re.findall(r"[a-z0-9]{4,}", needle)) & set(re.findall(r"[a-z0-9]{4,}", haystack)))
            if overlap:
                matches.append({"code": inv.code, "title": inv.title, "overlap_score": overlap})
        matches.sort(key=lambda m: m["overlap_score"], reverse=True)
        return {"agent": "Similarity Detection Agent", "action": body.action,
                "summary": f"{len(matches)} possible related investigation(s) found.",
                "data": {"matches": matches[:10]}}

    if body.action == "risk_scoring":
        severity = 1
        risk_words = {"temperature": 2, "contamination": 3, "sterile": 3, "release": 3,
                      "critical": 3, "batch": 2, "excursion": 2, "failure": 2}
        lowered = text.lower()
        score = sum(weight for word, weight in risk_words.items() if word in lowered)
        score = min(100, 20 + severity * 10 + score * 8)
        band = "High" if score >= 70 else "Medium" if score >= 45 else "Low"
        return {"agent": "Deviation Risk Agent", "action": body.action,
                "summary": f"Initial risk score: {score}/100 ({band}).",
                "data": {"score": score, "band": band,
                         "factors": [word for word in risk_words if word in lowered],
                         "note": "Screening score only; qualified quality review is required."}}

    if body.action == "evidence_matrix":
        s = _run("extract", text=text)
        s2 = _run("gaps", fields=s["fields"], causes=[], evidence_available=s["evidence_available"], text=text)
        return {"agent": "Evidence Matrix Agent", "action": body.action,
                "summary": "Available, missing, and verification evidence mapped by investigation need.",
                "data": s2["gaps"]}

    if body.action == "capa_prioritization":
        s = _run("extract", text=text)
        s2 = _run("gaps", fields=s["fields"], causes=[], evidence_available=s["evidence_available"], text=text)
        s3 = _run("capa", fields=s["fields"], causes=[], missing_evidence=s["missing_evidence"])
        priority = {"containment": 1, "corrective": 2, "preventive": 3, "effectiveness": 4}
        actions = sorted(s3["capa"], key=lambda c: priority.get(c["action_type"], 9))
        return {"agent": "CAPA Prioritization Agent", "action": body.action,
                "summary": "CAPA sequence prioritized by containment, correction, prevention, and effectiveness.",
                "data": {"actions": actions, "evidence_gaps": s2["gaps"]["missing"]}}

    if body.action == "timeline_builder":
        dates = sorted(set(re.findall(r"\b(?:\d{1,2}[-\s][A-Za-z]{3,9}[-,\s]\d{2,4}|\d{4}-\d{2}-\d{2})\b", text)))
        events = re.findall(r"(?i)(observed|detected|stopped|reported|reduced|reviewed|completed)[^.]{0,120}", text)
        return {"agent": "Deviation Timeline Agent", "action": body.action,
                "summary": f"Extracted {len(dates)} date reference(s) and {len(events)} event phrase(s).",
                "data": {"dates": dates, "events": [e.strip() for e in events[:20]],
                         "source_note": "Chronology requires human validation against original records."}}

    if body.action == "readiness_check":
        s = _run("extract", text=text)
        required = ["title", "incident_description", "process_equipment", "batch_reference",
                    "incident_date", "observed_impact", "immediate_action"]
        missing = [k for k in required if s["fields"][k] in {"", "Not provided"}]
        score = round((len(required) - len(missing)) * 100 / len(required))
        return {"agent": "Audit Readiness Agent", "action": body.action,
                "summary": f"Audit readiness baseline: {score}%.",
                "data": {"score": score, "missing_fields": missing,
                         "warnings": s["warnings"], "recommendation": "Complete missing records before formal approval."}}

    if body.action == "audit_export":
        s = _run("extract", text=text)
        return {"agent": "Audit Package Agent", "action": body.action,
                "summary": "Review-ready audit package draft prepared.",
                "data": {"export_format": "JSON",
                         "package": {"generated_on": date.today().isoformat(), "source_text": text,
                                     "extracted_fields": s["fields"], "field_metadata": s["field_meta"],
                                     "workflow_steps": s["steps"], "warnings": s["warnings"]},
                         "limitations": ["Draft only", "Not a GMP record", "Human approval required"]}}

    if body.action == "playwright_visual_evidence":
        return {"agent": "Playwright Evidence Agent", "action": body.action,
                "summary": "Browser evidence script prepared. Playwright will open the app and capture a timestamped screenshot.",
                "data": {"command": "cd frontend && npm run agent:e2e",
                         "url": "http://localhost:5173",
                         "output": "frontend/test-results/pharmarca-agent.png",
                         "checks": ["Dashboard loads", "New investigation navigation works",
                                    "Sample incident can be loaded", "Workspace is reachable"],
                         "control": "Screenshots are evidence aids; no records are submitted automatically."}}
