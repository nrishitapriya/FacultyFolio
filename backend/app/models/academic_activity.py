from datetime import datetime, timezone
from enum import Enum
from sqlalchemy import Column, Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.db.session import Base


class ActivityType(str, Enum):
    """Supported faculty academic achievement & development activity types."""

    FDP_CERTIFICATE = "FDP_CERTIFICATE"
    WORKSHOP = "WORKSHOP"
    CONFERENCE = "CONFERENCE"
    RESEARCH_PUBLICATION = "RESEARCH_PUBLICATION"
    AWARD_RECOGNITION = "AWARD_RECOGNITION"
    CERTIFICATION = "CERTIFICATION"
    SEMINAR_WEBINAR = "SEMINAR_WEBINAR"
    OTHER = "OTHER"


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class AcademicActivity(Base):
    """SQLAlchemy model for faculty workshops, conferences, publications, awards, and certifications."""

    __tablename__ = "ACADEMIC_ACTIVITIES"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    faculty_id = Column(
        Integer,
        ForeignKey("FACULTY.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    activity_type = Column(String(60), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    organization = Column(String(200), nullable=False)
    role_in_activity = Column(String(100), nullable=True)
    level = Column(String(60), nullable=True)
    activity_date = Column(Date, nullable=False)
    end_date = Column(Date, nullable=True)
    year = Column(Integer, nullable=False, index=True)
    duration_hours = Column(Float, nullable=True)
    credential_or_doi = Column(String(200), nullable=True)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utc_now)

    faculty = relationship("Faculty", back_populates="academic_activities")
    documents = relationship(
        "Document",
        back_populates="activity",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
