from datetime import date, datetime
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.utils.validators import require_non_empty_str


class PublicInstitutionInfoResponse(BaseModel):
    """Non-sensitive public institution branding and configurable contact placeholders."""

    institution_name: str
    has_logo: bool = False
    contact_email: str | None = None
    contact_phone: str | None = None
    institution_address: str | None = None


class InstitutionSettingsResponse(BaseModel):
    """Institutional branding and academic year configuration."""

    id: int = 1
    institution_name: str
    has_logo: bool = False
    contact_email: str | None = None
    contact_phone: str | None = None
    institution_address: str | None = None
    academic_year_start_month: int
    academic_year_start_day: int
    enable_financial_year: bool
    current_academic_year: int
    current_academic_year_label: str
    previous_academic_year: int
    previous_academic_year_label: str
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class InstitutionSettingsUpdate(BaseModel):
    """Admin payload for configuring institution name, contact info, academic year boundary, and FY support."""

    institution_name: str | None = Field(default=None, min_length=1, max_length=255)
    contact_email: EmailStr | str | None = Field(default=None, max_length=200)
    contact_phone: str | None = Field(default=None, max_length=50)
    institution_address: str | None = Field(default=None, max_length=400)
    academic_year_start_month: int | None = Field(default=None, ge=1, le=12)
    academic_year_start_day: int | None = Field(default=None, ge=1, le=28)
    enable_financial_year: bool | None = None

    @field_validator("institution_name")
    @classmethod
    def clean_institution_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return require_non_empty_str(value, "institution_name")

    @field_validator("contact_email", "contact_phone", "institution_address")
    @classmethod
    def clean_optional_contact(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = str(value).strip()
        return stripped or None


class CollegeRegistrationPublicStatusResponse(BaseModel):
    """Non-sensitive public status indicating whether college-password registration is active."""

    enabled: bool = False
    password_configured: bool = False
    expires_at: datetime | None = None
    is_expired: bool = False


class CollegeRegistrationSettingsResponse(BaseModel):
    """Admin-only metadata for College-Based Registration Password (never exposes secret/hash)."""

    enabled: bool = False
    password_configured: bool = False
    expires_at: datetime | None = None
    is_expired: bool = False
    password_updated_at: datetime | None = None
    registered_count: int = 0


class CollegeRegistrationPasswordUpdateRequest(BaseModel):
    """Admin payload to set or rotate the College Registration Password."""

    model_config = ConfigDict(extra="forbid")

    new_password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)
    enable_immediately: bool = True
    expires_at: datetime | date | None = None

    @field_validator("new_password", "confirm_password")
    @classmethod
    def check_not_blank(cls, value: str) -> str:
        if not value or not value.strip():
            raise ValueError("College registration password cannot be blank or whitespace.")
        return value

    @model_validator(mode="after")
    def check_match(self) -> "CollegeRegistrationPasswordUpdateRequest":
        if self.new_password != self.confirm_password:
            raise ValueError("New Password and Confirm Password do not match.")
        return self


class CollegeRegistrationStatusUpdateRequest(BaseModel):
    """Admin payload to enable/disable college-password registration or update expiry."""

    model_config = ConfigDict(extra="forbid")

    enabled: bool
    expires_at: datetime | date | None = None
    clear_expiry: bool = False
