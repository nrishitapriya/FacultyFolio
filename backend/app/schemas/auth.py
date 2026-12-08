from datetime import datetime
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models.user import ApprovalStatus, UserRole
from app.utils.validators import require_non_empty_str


class LoginRequest(BaseModel):
    """Email and password login payload with optional expected role verification."""

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)
    expected_role: UserRole | None = None

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class FacultyRegisterRequest(BaseModel):
    """Self-registration payload for Faculty members (pending Admin approval)."""

    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, max_length=150)
    employee_id: str = Field(..., min_length=1, max_length=50)
    department: str | None = Field(default=None, max_length=100)
    designation: str | None = Field(default=None, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("full_name", "department", "designation")
    @classmethod
    def validate_optional_strings(cls, value: str | None, info) -> str | None:
        if value is None:
            return None
        return require_non_empty_str(value, info.field_name)

    @field_validator("employee_id")
    @classmethod
    def validate_non_empty_employee_id(cls, value: str) -> str:
        return require_non_empty_str(value, "employee_id")

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @model_validator(mode="after")
    def validate_passwords_match(self) -> "FacultyRegisterRequest":
        if self.password != self.confirm_password:
            raise ValueError("Password and Confirm Password do not match.")
        return self


class FacultyRegisterResponse(BaseModel):
    """Confirmation returned after submitting a Faculty registration request."""

    message: str
    id: int
    full_name: str
    email: EmailStr
    employee_id: str
    department: str
    approval_status: ApprovalStatus
    registration_method: str = "ADMIN_APPROVAL"


class CollegePasswordRegisterRequest(BaseModel):
    """Self-registration payload using the College Passkey / Registration Password."""

    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(..., min_length=1, max_length=150)
    employee_id: str | None = Field(default=None, max_length=50)
    department: str = Field(..., min_length=1, max_length=100)
    designation: str | None = Field(default=None, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)
    college_passkey: str | None = Field(default=None, max_length=128)
    college_registration_password: str | None = Field(default=None, max_length=128)

    @field_validator("full_name", "department")
    @classmethod
    def validate_required_strings(cls, value: str, info) -> str:
        return require_non_empty_str(value, info.field_name)

    @field_validator("employee_id", "designation")
    @classmethod
    def validate_optional_strings(cls, value: str | None, info) -> str | None:
        if value is None:
            return None
        return require_non_empty_str(value, info.field_name)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("password")
    @classmethod
    def check_password_not_whitespace(cls, value: str, info) -> str:
        if not value or not value.strip():
            raise ValueError(f"{info.field_name} cannot be blank or whitespace.")
        return value

    @model_validator(mode="after")
    def validate_passwords_and_passkey(self) -> "CollegePasswordRegisterRequest":
        if self.password != self.confirm_password:
            raise ValueError("Password and Confirm Password do not match.")
        passkey = self.college_passkey or self.college_registration_password
        if not passkey or not passkey.strip():
            raise ValueError("College Passkey is required.")
        return self


class ForgotPasswordRequest(BaseModel):
    """Payload to initiate a password reset email."""

    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class ForgotPasswordResponse(BaseModel):
    """Generic public response that never reveals whether an email is registered."""

    message: str
    email_service_configured: bool
    missing_config_keys: list[str] = []


class ResetPasswordRequest(BaseModel):
    """Payload to complete a single-use password reset."""

    token: str = Field(..., min_length=16, max_length=256)
    new_password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)

    @model_validator(mode="after")
    def validate_passwords_match(self) -> "ResetPasswordRequest":
        if self.new_password != self.confirm_password:
            raise ValueError("New Password and Confirm Password do not match.")
        return self


class ChangePasswordRequest(BaseModel):
    """Authenticated payload allowing a user to update their own password."""

    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)
    confirm_new_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("new_password", "confirm_new_password")
    @classmethod
    def check_new_password_not_whitespace(cls, value: str, info) -> str:
        if not value or not value.strip():
            raise ValueError(f"{info.field_name} cannot be blank or whitespace.")
        return value

    @model_validator(mode="after")
    def validate_passwords(self) -> "ChangePasswordRequest":
        if self.new_password != self.confirm_new_password:
            raise ValueError("New Password and Confirm New Password do not match.")
        if self.new_password == self.current_password:
            raise ValueError("New password must be different from your current password.")
        return self


class AuthenticatedUserResponse(BaseModel):
    """Public profile of the currently authenticated user."""

    id: int
    full_name: str
    email: EmailStr
    role: UserRole
    department: str | None = None
    faculty_id: int | None = None
    approval_status: ApprovalStatus = ApprovalStatus.APPROVED
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class LoginResponse(BaseModel):
    """JWT access token response returned after successful login."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: AuthenticatedUserResponse
