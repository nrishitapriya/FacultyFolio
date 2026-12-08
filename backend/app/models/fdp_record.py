from datetime import datetime, timezone
from sqlalchemy import Column, Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.db.session import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class FDPRecord(Base):
    """SQLAlchemy model representing a Faculty Development Program (FDP) record."""

    __tablename__ = "FDP_RECORDS"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    faculty_id = Column(
        Integer,
        ForeignKey("FACULTY.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    program_name = Column(String(255), nullable=False)
    category = Column(String(100), nullable=False, index=True)
    duration_hours = Column(Float, nullable=False)
    start_date = Column(Date, nullable=False)
    end_date = Column(Date, nullable=False)
    year = Column(Integer, nullable=False, index=True)
    organizer = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    approval_status = Column(
        String(20), nullable=False, default="APPROVED", index=True
    )
    created_at = Column(DateTime(timezone=True), nullable=True, default=_utc_now)

    faculty = relationship("Faculty", back_populates="fdp_records")
    documents = relationship(
        "Document",
        back_populates="fdp_record",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
