from datetime import datetime, timezone
from enum import Enum
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import relationship

from app.db.session import Base


class UserRole(str, Enum):
    """Supported application RBAC roles."""

    ADMIN = "ADMIN"
    HOD = "HOD"
    FACULTY = "FACULTY"


class ApprovalStatus(str, Enum):
    """Account approval lifecycle states."""

    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    """SQLAlchemy model for authenticated application accounts."""

    __tablename__ = "USERS"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    full_name = Column(String(150), nullable=False)
    email = Column(String(150), nullable=False, unique=True, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, index=True)
    department = Column(String(100), nullable=True, index=True)
    faculty_id = Column(
        Integer,
        ForeignKey("FACULTY.id", ondelete="SET NULL"),
        nullable=True,
        unique=True,
        index=True,
    )
    approval_status = Column(
        String(20),
        nullable=False,
        default=ApprovalStatus.APPROVED.value,
        index=True,
    )
    registration_method = Column(
        String(30),
        nullable=False,
        default="ADMIN_APPROVAL",
    )
    is_active = Column(Boolean, nullable=False, default=True)
    token_version = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utc_now)

    faculty = relationship("Faculty", back_populates="user_account")
