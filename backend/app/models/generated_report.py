from datetime import date, datetime, timezone
from sqlalchemy import Column, Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.db.session import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class GeneratedReport(Base):
    """Persisted history of generated AI summaries, individual/bulk PDFs, Excels, and ZIP archives."""

    __tablename__ = "GENERATED_REPORTS"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    batch_id = Column(String(64), nullable=True, index=True)
    faculty_id = Column(
        Integer,
        ForeignKey("FACULTY.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    department = Column(String(100), nullable=True, index=True)
    generated_by_user_id = Column(
        Integer,
        ForeignKey("USERS.id", ondelete="SET NULL"),
        nullable=True,
    )
    report_title = Column(String(255), nullable=False)
    report_type = Column(String(40), nullable=False, index=True)
    scope_year = Column(Integer, nullable=True)
    period_label = Column(String(120), nullable=True)
    date_from = Column(Date, nullable=True)
    date_to = Column(Date, nullable=True)
    file_format = Column(String(20), nullable=False, default="PDF")
    generation_status = Column(String(20), nullable=False, default="COMPLETED", index=True)
    file_name = Column(String(255), nullable=True)
    storage_path = Column(String(500), nullable=True)
    error_message = Column(Text, nullable=True)
    total_fdp_count = Column(Integer, nullable=False, default=0)
    total_fdp_hours = Column(Float, nullable=False, default=0.0)
    total_activities = Column(Integer, nullable=False, default=0)
    summary_text = Column(Text, nullable=False)
    ai_source = Column(String(40), nullable=False, default="structured_fallback")
    groq_model = Column(String(100), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utc_now)

    faculty = relationship("Faculty", back_populates="generated_reports")
    generated_by_user = relationship("User")
