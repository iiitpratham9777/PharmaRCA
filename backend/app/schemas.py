from typing import Literal, Optional

from pydantic import BaseModel, Field

FIELD_KEYS = ["title", "incident_description", "process_equipment", "batch_reference",
              "incident_date", "observed_impact", "immediate_action"]


class IncidentFields(BaseModel):
    title: str = "Not provided"
    incident_description: str = "Not provided"
    process_equipment: str = "Not provided"
    batch_reference: str = "Not provided"
    incident_date: str = "Not provided"
    observed_impact: str = "Not provided"
    immediate_action: str = "Not provided"


class TextIn(BaseModel):
    text: str = Field(min_length=10, description="Incident text")


class ExtractOut(BaseModel):
    fields: IncidentFields
    field_meta: dict[str, str]
    evidence_available: list[str] = []
    missing_evidence: list[str] = []
    warnings: list[str] = []
    steps: list[str] = []


class AnalyzeIn(BaseModel):
    fields: IncidentFields
    method: Literal["five_whys", "fishbone", "both"] = "both"
    source_text: str = ""


class GapsIn(BaseModel):
    fields: IncidentFields
    causes: list[dict] = []
    evidence_available: list[str] = []
    source_text: str = ""


class CapaIn(BaseModel):
    fields: IncidentFields
    causes: list[dict] = []
    evidence_missing: list[str] = []


class AgentIn(BaseModel):
    text: str = Field(default="", max_length=50000)
    action: Literal[
        "autonomous_pipeline",
        "smart_extraction",
        "duplicate_detection",
        "risk_scoring",
        "evidence_matrix",
        "capa_prioritization",
        "timeline_builder",
        "readiness_check",
        "audit_export",
        "playwright_visual_evidence",
    ] = "autonomous_pipeline"


# ---- persistence payloads ----
class EvidenceIO(BaseModel):
    uid: str
    kind: Literal["available", "missing", "required"]
    description: str
    source_reference: str = ""
    linked_cause: str = ""
    verification_status: str = "Unverified"


class CapaIO(BaseModel):
    uid: str
    action_type: Literal["containment", "corrective", "preventive", "effectiveness"]
    description: str
    rationale: str = ""
    owner_role: str = ""
    due_date: str = ""
    verification_method: str = ""
    status: Literal["Proposed", "Accepted", "Rejected", "In Progress", "Completed"] = "Proposed"
    ai_generated: bool = True


class AnalysisIO(BaseModel):
    method: str = "both"
    five_whys: list[dict] = []
    fishbone: dict = {}
    causes: list[dict] = []
    model_info: str = ""


class SourceIO(BaseModel):
    source_type: Literal["pdf", "text", "email"] = "text"
    filename: str = ""
    extracted_text: str = ""


class InvestigationIn(BaseModel):
    fields: IncidentFields
    field_meta: dict[str, str] = {}
    method: str = "both"
    status: Literal["Draft", "Pending Review", "Reviewed"] = "Draft"
    reviewer: str = "Quality Reviewer"
    source: Optional[SourceIO] = None
    analysis: Optional[AnalysisIO] = None
    evidence: list[EvidenceIO] = []
    capas: list[CapaIO] = []
