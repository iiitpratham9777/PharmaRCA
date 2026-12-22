"""Persistence + review-history logic."""
from datetime import date

from sqlalchemy import func
from sqlalchemy.orm import Session

from . import models as m
from .schemas import FIELD_KEYS, InvestigationIn

CLOSED = {"Completed", "Rejected"}


def serialize(inv: m.Investigation, with_history: bool = True) -> dict:
    a = inv.analysis
    src = inv.sources[0] if inv.sources else None
    out = {
        "id": inv.id, "code": inv.code, "status": inv.status, "method": inv.method, "reviewer": inv.reviewer,
        "created_at": inv.created_at.isoformat(), "updated_at": inv.updated_at.isoformat(),
        "fields": {k: getattr(inv, k) for k in FIELD_KEYS}, "field_meta": inv.field_meta or {},
        "source": {"source_type": src.source_type, "filename": src.filename, "extracted_text": src.extracted_text} if src else None,
        "analysis": {"method": a.method, "five_whys": a.five_whys, "fishbone": a.fishbone, "causes": a.causes,
                     "model_info": a.model_info} if a else None,
        "evidence": [{"uid": e.uid, "kind": e.kind, "description": e.description, "source_reference": e.source_reference,
                      "linked_cause": e.linked_cause, "verification_status": e.verification_status} for e in inv.evidence],
        "capas": [{"uid": c.uid, "action_type": c.action_type, "description": c.description, "rationale": c.rationale,
                   "owner_role": c.owner_role, "due_date": c.due_date, "verification_method": c.verification_method,
                   "status": c.status, "ai_generated": c.ai_generated} for c in inv.capas],
    }
    if with_history:
        out["history"] = [{"actor": h.actor, "action": h.action, "field": h.field, "old_value": h.old_value,
                           "new_value": h.new_value, "created_at": h.created_at.isoformat()} for h in inv.history]
    return out


def _log(db, inv, actor, action, field="", old="", new=""):
    db.add(m.ReviewHistory(investigation_id=inv.id, actor=actor, action=action, field=field,
                           old_value=str(old)[:2000], new_value=str(new)[:2000]))


def _diff(db, inv, payload: InvestigationIn, old: dict, actor: str):
    for k in FIELD_KEYS:
        new = getattr(payload.fields, k)
        if old["fields"].get(k) != new:
            _log(db, inv, actor, "field_edited", k, old["fields"].get(k), new)
    if old["status"] != payload.status:
        _log(db, inv, actor, "status_changed", "status", old["status"], payload.status)
    old_causes = {c["uid"]: c for c in (old["analysis"] or {}).get("causes", [])}
    for c in (payload.analysis.causes if payload.analysis else []):
        prev = old_causes.get(c.get("uid"))
        if prev is None:
            _log(db, inv, "AI", "cause_suggested", c.get("title", ""), "", c.get("evidence_status", ""))
        else:
            for key in ("decision", "confirmed", "title"):
                if prev.get(key) != c.get(key):
                    _log(db, inv, actor, f"cause_{key}", c.get("title", ""), prev.get(key), c.get(key))
    old_capa = {c["uid"]: c for c in old["capas"]}
    for c in payload.capas:
        prev = old_capa.get(c.uid)
        if prev is None:
            _log(db, inv, "AI" if c.ai_generated else actor, "capa_added", c.action_type, "", c.description)
        else:
            for key in ("status", "description", "owner_role", "due_date"):
                if prev.get(key) != getattr(c, key):
                    _log(db, inv, actor, f"capa_{key}", c.description[:80], prev.get(key), getattr(c, key))


def save(db: Session, payload: InvestigationIn, inv_id: int | None = None) -> m.Investigation:
    actor = payload.reviewer or "Quality Reviewer"
    if inv_id is None:
        inv = m.Investigation()
        db.add(inv)
        db.flush()
        inv.code = f"INV-{inv.id:04d}"
        old = None
        _log(db, inv, actor, "created", "", "", payload.fields.title)
    else:
        inv = db.get(m.Investigation, inv_id)
        if not inv:
            raise LookupError("Investigation not found")
        old = serialize(inv, with_history=False)

    for k in FIELD_KEYS:
        setattr(inv, k, getattr(payload.fields, k))
    inv.field_meta, inv.method, inv.status, inv.reviewer = payload.field_meta, payload.method, payload.status, actor

    if old:
        _diff(db, inv, payload, old, actor)

    inv.sources.clear(); inv.evidence.clear(); inv.capas.clear()
    db.flush()
    if inv.analysis:
        db.delete(inv.analysis); db.flush()
    if payload.source:
        inv.sources.append(m.SourceDocument(**payload.source.model_dump(), processing_status="processed"))
    if payload.analysis:
        inv.analysis = m.RCAAnalysis(**payload.analysis.model_dump())
    for e in payload.evidence:
        inv.evidence.append(m.EvidenceItem(**e.model_dump()))
    for c in payload.capas:
        inv.capas.append(m.CapaAction(**c.model_dump()))
    if old is None:
        for c in (payload.analysis.causes if payload.analysis else []):
            _log(db, inv, "AI", "cause_suggested", c.get("title", ""), "", c.get("evidence_status", ""))
    db.commit()
    db.refresh(inv)
    return inv


def dashboard(db: Session) -> dict:
    by_status = dict(db.query(m.Investigation.status, func.count()).group_by(m.Investigation.status).all())
    capas = db.query(m.CapaAction).all()
    today = date.today().isoformat()
    open_c = [c for c in capas if c.status not in CLOSED and c.status != "Proposed"]
    overdue = [c for c in open_c if c.due_date and c.due_date < today]
    recent = db.query(m.Investigation).order_by(m.Investigation.updated_at.desc()).limit(5).all()
    return {"total": sum(by_status.values()), "drafts": by_status.get("Draft", 0),
            "pending_review": by_status.get("Pending Review", 0), "reviewed": by_status.get("Reviewed", 0),
            "open_capas": len(open_c), "overdue_capas": len(overdue),
            "proposed_capas": len([c for c in capas if c.status == "Proposed"]),
            "recent": [{"id": i.id, "code": i.code, "title": i.title, "status": i.status,
                        "updated_at": i.updated_at.isoformat()} for i in recent]}
