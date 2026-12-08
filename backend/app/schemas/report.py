from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


class GeneratedReportResponse(BaseModel):
    """Serialized record of a generated AI summary, PDF, Excel, or bulk ZIP report."""

    id: int
    batch_id: str | None = None
    faculty_id: int | None = None
    faculty_name: str | None = None
    employee_id: str | None = None
    department: str | None = None
    report_title: str
    report_type: str
    scope_year: int | None = None
    period_label: str | None = None
    date_from: date | None = None
    date_to: date | None = None
    file_format: str = "PDF"
    generation_status: str = "COMPLETED"
    file_name: str | None = None
    has_file: bool = False
    error_message: str | None = None
    total_fdp_count: int = 0
    total_fdp_hours: float = 0.0
    total_activities: int = 0
    summary_text: str
    ai_source: str = "structured_fallback"
    groq_model: str | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BulkReportRequest(BaseModel):
    """Admin request for bulk individual report generation (PDF, Excel, and ZIP)."""

    scope: Literal["selected", "department", "all"] = "selected"
    faculty_ids: list[int] = Field(default_factory=list)
    department: str | None = Field(default=None, max_length=100)
    period_type: Literal[
        "all",
        "current_academic_year",
        "previous_academic_year",
        "academic_year",
        "calendar_year",
        "financial_year",
        "custom",
    ] = "all"
    year: int | None = Field(default=None, ge=1950, le=2100)
    start_date: date | None = None
    end_date: date | None = None
    include_pdf: bool = True
    include_excel: bool = True


class ConsolidatedReportRequest(BaseModel):
    """Admin request for one consolidated PDF or Excel covering selected, department, or all faculty."""

    scope: Literal["selected", "department", "all"] = "selected"
    faculty_ids: list[int] = Field(default_factory=list)
    department: str | None = Field(default=None, max_length=100)
    period_type: Literal[
        "all",
        "current_academic_year",
        "previous_academic_year",
        "academic_year",
        "calendar_year",
        "financial_year",
        "custom",
    ] = "all"
    year: int | None = Field(default=None, ge=1950, le=2100)
    start_date: date | None = None
    end_date: date | None = None


class BulkFacultyTarget(BaseModel):
    faculty_id: int
    faculty_name: str
    employee_id: str
    department: str
    designation: str


class BulkPrepareResponse(BaseModel):
    batch_id: str
    scope: str
    department: str | None = None
    period_label: str
    date_from: date | None = None
    date_to: date | None = None
    total_selected: int
    targets: list[BulkFacultyTarget]


class BulkItemResult(BaseModel):
    faculty_id: int
    faculty_name: str
    employee_id: str
    department: str
    status: Literal["COMPLETED", "FAILED"]
    pdf_report_id: int | None = None
    pdf_filename: str | None = None
    excel_report_id: int | None = None
    excel_filename: str | None = None
    fdp_count: int = 0
    total_hours: float = 0.0
    error_message: str | None = None


class BulkFinalizeZipRequest(BaseModel):
    batch_id: str = Field(..., min_length=4, max_length=64)
    scope: str = "selected"
    department: str | None = None
    period_label: str = "All Recorded Periods"
    date_from: date | None = None
    date_to: date | None = None
    report_ids: list[int] = Field(default_factory=list)
    include_excel: bool = True


class BulkReportResponse(BaseModel):
    batch_id: str
    scope: str
    department: str | None = None
    period_label: str
    date_from: date | None = None
    date_to: date | None = None
    total_selected: int
    generated_count: int
    remaining_count: int
    success_count: int
    failed_count: int
    zip_report_id: int | None = None
    zip_filename: str | None = None
    items: list[BulkItemResult]
