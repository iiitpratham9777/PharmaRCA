"""End-to-end API test. The Groq call is stubbed; everything else (LangGraph, DB, review history) is real."""
import os

os.environ["DATABASE_URL"] = "sqlite:///./test.db"
os.environ["GROQ_API_KEY"] = "test"

from fastapi.testclient import TestClient  # noqa: E402

from app import llm  # noqa: E402
from app.main import app  # noqa: E402

TEXT = ("Batch B-104: during API manufacturing the reactor temperature exceeded the approved operating range by 5 C "
        "on 12 March 2026. Operator stopped heating. Equipment logs are pending review.")


def fake(system, user, max_tokens=0):
    if "Extract the incident" in system:
        return {"title": "Reactor temperature excursion", "incident_description": "Reactor temperature exceeded range",
                "process_equipment": "Reactor", "batch_reference": "B-999", "incident_date": "12 March 2026",
                "observed_impact": "Not confirmed", "immediate_action": "N/A",
                "evidence_available": ["Incident description"], "missing_evidence": ["Temperature trend"]}
    if "RCA DRAFT" in system:
        return {"five_whys": [{"question": "Why high?", "answer": "Suspected cooling issue", "evidence_needed": "cooling logs"}],
                "fishbone": {"Machine": ["sensor"]},
                "causes": [{"title": "Sensor malfunction", "category": "Measurement", "reasoning": "r",
                            "evidence_status": "CONFIRMED", "evidence_required": ["calibration"]}]}
    if "evidence gaps" in system:
        return {"evidence_available": [{"description": "Incident text", "source_reference": "para 1"}],
                "evidence_missing": [{"description": "Equipment logs", "linked_cause": "Sensor malfunction"}], "evidence_required": []}
    return {"actions": [{"action_type": "corrective", "description": "Inspect sensor", "rationale": "x",
                         "owner_role": "Maintenance Engineer", "verification_method": "v", "conditional_on": "calibration fails"}]}


llm.call_json = fake
c = TestClient(app)


def test_full_flow():
    assert c.get("/api/v1/health").json()["status"] == "ok"
    r = c.post("/api/v1/ingest", data={"source_type": "text", "text": TEXT}).json()
    ex = c.post("/api/v1/rca/extract", json={"text": r["text"]}).json()
    assert ex["fields"]["batch_reference"] == "Not provided"          # hallucinated batch cleared
    assert ex["fields"]["immediate_action"] == "Not provided"
    assert ex["steps"] == ["extract", "validate"]
    an = c.post("/api/v1/rca/analyze", json={"fields": ex["fields"], "source_text": r["text"]}).json()
    assert an["causes"][0]["evidence_status"] == "Unverified" and an["causes"][0]["confirmed"] is False
    gaps = c.post("/api/v1/rca/evidence-gaps", json={"fields": ex["fields"], "causes": an["causes"]}).json()
    capa = c.post("/api/v1/capa/generate", json={"fields": ex["fields"], "causes": an["causes"]}).json()
    assert capa["actions"][0]["status"] == "Proposed" and capa["actions"][0]["description"].startswith("If confirmed")
    payload = {"fields": ex["fields"], "field_meta": ex["field_meta"], "method": "both", "status": "Draft",
               "source": {"source_type": "text", "extracted_text": r["text"]},
               "analysis": {k: an[k] for k in ("method", "five_whys", "fishbone", "causes")},
               "evidence": gaps["available"] + gaps["missing"], "capas": capa["actions"]}
    saved = c.post("/api/v1/investigations", json=payload)
    assert saved.status_code == 201
    iid = saved.json()["id"]
    payload["fields"]["batch_reference"] = "B-104"
    payload["analysis"]["causes"][0]["decision"] = "accepted"
    payload["status"] = "Pending Review"
    assert c.put(f"/api/v1/investigations/{iid}", json=payload).status_code == 200
    back = c.get(f"/api/v1/investigations/{iid}").json()
    assert back["fields"]["batch_reference"] == "B-104" and back["analysis"]["causes"][0]["decision"] == "accepted"
    actions = {h["action"] for h in back["history"]}
    assert {"created", "field_edited", "cause_decision", "status_changed", "cause_suggested"} <= actions
    assert c.get("/api/v1/dashboard").json()["total"] >= 1
    assert c.get("/api/v1/investigations/9999").status_code == 404
    assert c.post("/api/v1/ingest", data={"source_type": "pdf"}).status_code == 422


def test_agent_features():
    full = c.post("/api/v1/agent/run", json={"text": TEXT, "action": "autonomous_pipeline"})
    assert full.status_code == 200
    assert full.json()["action"] == "autonomous_pipeline"
    assert "fields" in full.json()["data"]

    for action in (
        "smart_extraction", "risk_scoring", "evidence_matrix", "capa_prioritization",
        "timeline_builder", "readiness_check", "audit_export", "playwright_visual_evidence",
    ):
        r = c.post("/api/v1/agent/run", json={"text": TEXT, "action": action})
        assert r.status_code == 200, (action, r.text)
        assert r.json()["agent"]

    duplicate = c.post("/api/v1/agent/run", json={"text": "B-104 reactor temperature", "action": "duplicate_detection"})
    assert duplicate.status_code == 200
