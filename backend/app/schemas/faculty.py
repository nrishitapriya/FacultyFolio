from datetime import datetime
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.academic_activity import AcademicActivityResponse
from app.schemas.document import DocumentResponse
from app.schemas.fdp_record import FDPRecordResponse
from app.utils.validators import require_non_empty_str


class FacultyBase(BaseModel):
    """Shared fields and validation rules for faculty profiles."""

    faculty_name: str = Field(..., min_length=1, max_length=150)
    employee_id: str = Field(..., min_length=1, max_length=50)
    department: str = Field(..., min_length=1, max_length=100)
    designation: str = Field(..., min_length=1, max_length=100)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=30)
    qualification: str | None = Field(default=None, max_length=150)
    specialization: str | None = Field(default=None, max_length=200)
    experience_years: float | None = Field(default=None, ge=0, le=70)
    bio: str | None = Field(default=None, max_length=2000)

    @field_validator("faculty_name", "employee_id", "department", "designation")
    @classmethod
    def validate_non_empty_strings(cls, value: str, info) -> str:
        return require_non_empty_str(value, info.field_name)

    @field_validator("phone", "qualification", "specialization", "bio")
    @classmethod
    def clean_optional_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class FacultyCreate(FacultyBase):
    """Payload for registering a new faculty member (Admin)."""


class FacultyUpdate(BaseModel):
    """Payload for updating an existing faculty member (Admin)."""

    faculty_name: str | None = Field(default=None, min_length=1, max_length=150)
    employee_id: str | None = Field(default=None, min_length=1, max_length=50)
    department: str | None = Field(default=None, min_length=1, max_length=100)
    designation: str | None = Field(default=None, min_length=1, max_length=100)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=30)
    qualification: str | None = Field(default=None, max_length=150)
    specialization: str | None = Field(default=None, max_length=200)
    experience_years: float | None = Field(default=None, ge=0, le=70)
    bio: str | None = Field(default=None, max_length=2000)

    @field_validator("faculty_name", "employee_id", "department", "designation")
    @classmethod
    def validate_optional_non_empty_strings(cls, value: str | None, info) -> str | None:
        if value is None:
            return None
        return require_non_empty_str(value, info.field_name)

    @field_validator("phone", "qualification", "specialization", "bio")
    @classmethod
    def clean_optional_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class FacultySelfUpdate(BaseModel):
    """Restricted payload for Faculty self-service profile updates (forbids role/employee_id/department)."""

    model_config = ConfigDict(extra="forbid")

    faculty_name: str | None = Field(default=None, min_length=1, max_length=150)
    designation: str | None = Field(default=None, min_length=1, max_length=100)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=30)
    qualification: str | None = Field(default=None, max_length=150)
    specialization: str | None = Field(default=None, max_length=200)
    experience_years: float | None = Field(default=None, ge=0, le=70)
    bio: str | None = Field(default=None, max_length=2000)

    @field_validator("faculty_name", "designation")
    @classmethod
    def validate_required_if_set(cls, value: str | None, info) -> str | None:
        if value is None:
            return None
        return require_non_empty_str(value, info.field_name)

    @field_validator("phone", "qualification", "specialization", "bio")
    @classmethod
    def clean_optional_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class FacultyResponse(FacultyBase):
    """Serialized faculty profile returned by the API."""

    id: int
    registration_method: str | None = None
    registered_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class FacultyDetailResponse(FacultyResponse):
    """Individual faculty profile enriched with FDP totals, activities, and documents."""

    total_fdp_count: int = 0
    total_fdp_hours: float = 0.0
    approved_fdp_count: int = 0
    pending_fdp_count: int = 0
    rejected_fdp_count: int = 0
    total_activities: int = 0
    total_documents: int = 0
    fdp_records: list[FDPRecordResponse] = []
    academic_activities: list[AcademicActivityResponse] = []
    documents: list[DocumentResponse] = []
