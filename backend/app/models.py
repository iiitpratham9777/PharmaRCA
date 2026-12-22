from datetime import datetime

from sqlalchemy import JSON, Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from .db import Base


class Investigation(Base):
    __tablename__ = "investigations"
    id = Column(Integer, primary_key=True)
    code = Column(String(20), unique=True, index=True)
    title = Column(String(300), default="Untitled investigation")
    incident_description = Column(Text, default="")
    process_equipment = Column(String(300), default="")
    batch_reference = Column(String(120), default="")
    incident_date = Column(String(60), default="")
    observed_impact = Column(Text, default="")
    immediate_action = Column(Text, default="")
    field_meta = Column(JSON, default=dict)  # {field: ai | human | missing | needs_review}
    method = Column(String(20), default="both")
    status = Column(String(30), default="Draft")  # Draft | Pending Review | Reviewed
    reviewer = Column(String(120), default="")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    sources = relationship("SourceDocument", cascade="all, delete-orphan", back_populates="investigation")
    analysis = relationship("RCAAnalysis", uselist=False, cascade="all, delete-orphan", back_populates="investigation")
    evidence = relationship("EvidenceItem", cascade="all, delete-orphan", back_populates="investigation")
    capas = relationship("CapaAction", cascade="all, delete-orphan", back_populates="investigation")
    history = relationship("ReviewHistory", cascade="all, delete-orphan", back_populates="investigation",
                           order_by="ReviewHistory.id.desc()")


class SourceDocument(Base):
    __tablename__ = "source_documents"
    id = Column(Integer, primary_key=True)
    investigation_id = Column(Integer, ForeignKey("investigations.id"))
    source_type = Column(String(20))  # pdf | text | email
    filename = Column(String(300), default="")
    extracted_text = Column(Text, default="")
    processing_status = Column(String(30), default="processed")
    investigation = relationship("Investigation", back_populates="sources")


class RCAAnalysis(Base):
    __tablename__ = "rca_analyses"
    id = Column(Integer, primary_key=True)
    investigation_id = Column(Integer, ForeignKey("investigations.id"))
    method = Column(String(20), default="both")
    five_whys = Column(JSON, default=list)
    fishbone = Column(JSON, default=dict)
    causes = Column(JSON, default=list)  # each has uid, decision (pending|accepted|rejected), confirmed (bool)
    model_info = Column(String(120), default="")
    investigation = relationship("Investigation", back_populates="analysis")


class EvidenceItem(Base):
    __tablename__ = "evidence_items"
    id = Column(Integer, primary_key=True)
    investigation_id = Column(Integer, ForeignKey("investigations.id"))
    uid = Column(String(40))
    kind = Column(String(20))  # available | missing | required
    description = Column(Text)
    source_reference = Column(String(300), default="")
    linked_cause = Column(String(300), default="")
    verification_status = Column(String(30), default="Unverified")  # Unverified | Verified | Not available
    investigation = relationship("Investigation", back_populates="evidence")


class CapaAction(Base):
    __tablename__ = "capa_actions"
    id = Column(Integer, primary_key=True)
    investigation_id = Column(Integer, ForeignKey("investigations.id"))
    uid = Column(String(40))
    action_type = Column(String(30))  # containment | corrective | preventive | effectiveness
    description = Column(Text)
    rationale = Column(Text, default="")
    owner_role = Column(String(120), default="")
    due_date = Column(String(20), default="")
    verification_method = Column(Text, default="")
    status = Column(String(20), default="Proposed")  # Proposed | Accepted | Rejected | In Progress | Completed
    ai_generated = Column(Boolean, default=True)
    investigation = relationship("Investigation", back_populates="capas")


class ReviewHistory(Base):
    __tablename__ = "review_history"
    id = Column(Integer, primary_key=True)
    investigation_id = Column(Integer, ForeignKey("investigations.id"))
    actor = Column(String(120))  # "AI" or reviewer name
    action = Column(String(40))
    field = Column(String(120), default="")
    old_value = Column(Text, default="")
    new_value = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.utcnow)
    investigation = relationship("Investigation", back_populates="history")
