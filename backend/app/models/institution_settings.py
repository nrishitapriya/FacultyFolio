from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Integer, String

from app.db.session import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class InstitutionSettings(Base):
    """Singleton institutional configuration for branding and reporting periods."""

    __tablename__ = "INSTITUTION_SETTINGS"

    id = Column(Integer, primary_key=True, default=1)
    institution_name = Column(
        String(255), nullable=False, default="FacultyFolio Institution"
    )
    logo_path = Column(String(500), nullable=True)
    contact_email = Column(String(200), nullable=True)
    contact_phone = Column(String(50), nullable=True)
    institution_address = Column(String(400), nullable=True)
    academic_year_start_month = Column(Integer, nullable=False, default=6)
    academic_year_start_day = Column(Integer, nullable=False, default=1)
    enable_financial_year = Column(Boolean, nullable=False, default=True)
    college_reg_password_hash = Column(String(255), nullable=True)
    college_reg_enabled = Column(Boolean, nullable=False, default=False)
    college_reg_expires_at = Column(DateTime(timezone=True), nullable=True)
    college_reg_password_updated_at = Column(DateTime(timezone=True), nullable=True)
    college_reg_count = Column(Integer, nullable=False, default=0)
    updated_at = Column(
        DateTime(timezone=True), nullable=False, default=_utc_now, onupdate=_utc_now
    )
