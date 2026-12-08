from datetime import date, datetime
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.document import DocumentResponse
from app.utils.validators import require_non_empty_str


class FDPRecordBase(BaseModel):
    """Shared fields and validation rules for FDP records."""

    program_name: str = Field(..., min_length=1, max_length=255)
    category: str = Field(..., min_length=1, max_length=100)
    duration_hours: float = Field(
        ..., gt=0, le=2000, description="Program duration in hours (must be > 0)."
    )
    start_date: date
    end_date: date
    year: int = Field(..., ge=1950, le=2100)
    organizer: str = Field(..., min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("program_name", "category", "organizer")
    @classmethod
    def validate_non_empty_strings(cls, value: str, info) -> str:
        return require_non_empty_str(value, info.field_name)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def validate_dates_and_year(self) -> "FDPRecordBase":
        if self.end_date < self.start_date:
            raise ValueError("end_date cannot be earlier than start_date.")
        if not (self.start_date.year <= self.year <= self.end_date.year):
            raise ValueError(
                "year must fall within the start_date and end_date year range."
            )
        return self


class FDPRecordCreate(FDPRecordBase):
    """Payload for creating a new FDP record (Admin provides faculty_id; Faculty omits or matches own)."""

    faculty_id: int | None = Field(default=None, gt=0, description="ID of the faculty member.")


class FDPRecordUpdate(BaseModel):
    """Payload for updating an existing FDP record."""

    faculty_id: int | None = Field(default=None, gt=0)
    program_name: str | None = Field(default=None, min_length=1, max_length=255)
    category: str | None = Field(default=None, min_length=1, max_length=100)
    duration_hours: float | None = Field(default=None, gt=0, le=2000)
    start_date: date | None = None
    end_date: date | None = None
    year: int | None = Field(default=None, ge=1950, le=2100)
    organizer: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("program_name", "category", "organizer")
    @classmethod
    def validate_optional_non_empty_strings(cls, value: str | None, info) -> str | None:
        if value is None:
            return None
        return require_non_empty_str(value, info.field_name)

    @field_validator("description")
    @classmethod
    def clean_optional_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class FDPRecordResponse(FDPRecordBase):
    """Serialized FDP record returned by the API."""

    id: int
    faculty_id: int
    faculty_name: str | None = None
    approval_status: str = "APPROVED"
    created_at: datetime | None = None
    documents: list[DocumentResponse] = []

    model_config = ConfigDict(from_attributes=True)
