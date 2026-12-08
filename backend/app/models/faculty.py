from sqlalchemy import Column, Float, Integer, String, Text
from sqlalchemy.orm import relationship

from app.db.session import Base


class Faculty(Base):
    """SQLAlchemy model representing a faculty member."""

    __tablename__ = "FACULTY"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    faculty_name = Column(String(150), nullable=False)
    employee_id = Column(String(50), nullable=False, unique=True, index=True)
    department = Column(String(100), nullable=False, index=True)
    designation = Column(String(100), nullable=False)
    email = Column(String(150), nullable=False)
    phone = Column(String(30), nullable=True)
    qualification = Column(String(150), nullable=True)
    specialization = Column(String(200), nullable=True)
    experience_years = Column(Float, nullable=True)
    bio = Column(Text, nullable=True)

    fdp_records = relationship(
        "FDPRecord",
        back_populates="faculty",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    academic_activities = relationship(
        "AcademicActivity",
        back_populates="faculty",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    documents = relationship(
        "Document",
        back_populates="faculty",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    generated_reports = relationship(
        "GeneratedReport",
        back_populates="faculty",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    user_account = relationship(
        "User",
        back_populates="faculty",
        uselist=False,
    )
