from datetime import date, datetime
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.academic_activity import ActivityType
from app.schemas.document import DocumentResponse
from app.utils.validators import require_non_empty_str


class AcademicActivityBase(BaseModel):
    """Shared fields and validation for workshops, conferences, certifications, publications, awards."""

    activity_type: ActivityType
    title: str = Field(..., min_length=1, max_length=255)
    organization: str = Field(..., min_length=1, max_length=200)
    role_in_activity: str | None = Field(default=None, max_length=100)
    level: str | None = Field(default=None, max_length=60)
    activity_date: date
    end_date: date | None = None
    year: int = Field(..., ge=1950, le=2100)
    duration_hours: float | None = Field(default=None, gt=0, le=2000)
    credential_or_doi: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("title", "organization")
    @classmethod
    def validate_required_strings(cls, value: str, info) -> str:
        return require_non_empty_str(value, info.field_name)

    @field_validator("role_in_activity", "level", "credential_or_doi", "description")
    @classmethod
    def clean_optional_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def validate_dates_and_year(self) -> "AcademicActivityBase":
        effective_end = self.end_date or self.activity_date
        if effective_end < self.activity_date:
            raise ValueError("end_date cannot be earlier than activity_date.")
        if not (self.activity_date.year <= self.year <= effective_end.year):
            raise ValueError("year must fall within the activity date range.")
        return self


class AcademicActivityCreate(AcademicActivityBase):
    """Payload for creating a faculty academic achievement or activity."""

    faculty_id: int | None = Field(default=None, gt=0)


class AcademicActivityUpdate(BaseModel):
    """Payload for updating an existing academic activity."""

    activity_type: ActivityType | None = None
    title: str | None = Field(default=None, min_length=1, max_length=255)
    organization: str | None = Field(default=None, min_length=1, max_length=200)
    role_in_activity: str | None = Field(default=None, max_length=100)
    level: str | None = Field(default=None, max_length=60)
    activity_date: date | None = None
    end_date: date | None = None
    year: int | None = Field(default=None, ge=1950, le=2100)
    duration_hours: float | None = Field(default=None, gt=0, le=2000)
    credential_or_doi: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("title", "organization")
    @classmethod
    def validate_optional_required(cls, value: str | None, info) -> str | None:
        if value is None:
            return None
        return require_non_empty_str(value, info.field_name)

    @field_validator("role_in_activity", "level", "credential_or_doi", "description")
    @classmethod
    def clean_optional_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class AcademicActivityResponse(AcademicActivityBase):
    """Serialized academic activity returned by the API."""

    id: int
    faculty_id: int
    faculty_name: str | None = None
    created_at: datetime
    documents: list[DocumentResponse] = []

    model_config = ConfigDict(from_attributes=True)
