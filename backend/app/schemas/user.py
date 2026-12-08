from datetime import datetime
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models.user import ApprovalStatus, UserRole
from app.utils.validators import require_non_empty_str


class UserCreate(BaseModel):
    """Admin payload for creating HOD, Faculty, or Admin user accounts."""

    full_name: str = Field(..., min_length=1, max_length=150)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    role: UserRole
    department: str | None = Field(default=None, max_length=100)
    faculty_id: int | None = Field(default=None, gt=0)
    is_active: bool = True

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        return require_non_empty_str(value, "full_name")

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("department")
    @classmethod
    def clean_department(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def validate_role_requirements(self) -> "UserCreate":
        if self.role == UserRole.HOD and not self.department:
            raise ValueError("department is required for HOD accounts.")
        if self.role == UserRole.FACULTY and not self.department and not self.faculty_id:
            raise ValueError(
                "Provide either a linked faculty_id or a department for FACULTY accounts."
            )
        return self


class UserUpdate(BaseModel):
    """Admin payload for updating user account details, role, or status."""

    full_name: str | None = Field(default=None, min_length=1, max_length=150)
    email: EmailStr | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)
    role: UserRole | None = None
    department: str | None = Field(default=None, max_length=100)
    faculty_id: int | None = Field(default=None, gt=0)
    is_active: bool | None = None

    @field_validator("full_name")
    @classmethod
    def validate_optional_full_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return require_non_empty_str(value, "full_name")

    @field_validator("email")
    @classmethod
    def normalize_optional_email(cls, value: EmailStr | None) -> str | None:
        if value is None:
            return None
        return str(value).strip().lower()

    @field_validator("department")
    @classmethod
    def clean_optional_department(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class UserStatusUpdate(BaseModel):
    """Payload to activate or deactivate a user account."""

    is_active: bool


class UserResponse(BaseModel):
    """Serialized user account returned to Admin (never includes password_hash)."""

    id: int
    full_name: str
    email: EmailStr
    role: UserRole
    department: str | None = None
    faculty_id: int | None = None
    faculty_name: str | None = None
    employee_id: str | None = None
    designation: str | None = None
    approval_status: ApprovalStatus = ApprovalStatus.APPROVED
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
