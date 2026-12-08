from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import relationship

from app.db.session import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Document(Base):
    """SQLAlchemy model storing metadata for securely uploaded certificates and proofs."""

    __tablename__ = "DOCUMENTS"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    faculty_id = Column(
        Integer,
        ForeignKey("FACULTY.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    uploaded_by_user_id = Column(
        Integer,
        ForeignKey("USERS.id", ondelete="SET NULL"),
        nullable=True,
    )
    fdp_record_id = Column(
        Integer,
        ForeignKey("FDP_RECORDS.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    activity_id = Column(
        Integer,
        ForeignKey("ACADEMIC_ACTIVITIES.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    title = Column(String(200), nullable=False)
    document_type = Column(String(60), nullable=False, default="CERTIFICATE")
    original_filename = Column(String(255), nullable=False)
    stored_filename = Column(String(255), nullable=False, unique=True)
    content_type = Column(String(100), nullable=False)
    file_size_bytes = Column(Integer, nullable=False)
    storage_path = Column(String(500), nullable=False)
    uploaded_at = Column(DateTime(timezone=True), nullable=False, default=_utc_now)

    faculty = relationship("Faculty", back_populates="documents")
    fdp_record = relationship("FDPRecord", back_populates="documents")
    activity = relationship("AcademicActivity", back_populates="documents")
