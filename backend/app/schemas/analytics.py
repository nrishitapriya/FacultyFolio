from datetime import date, datetime
from pydantic import BaseModel


class ResolvedPeriodResponse(BaseModel):
    period_type: str
    period_label: str
    date_from: date | None = None
    date_to: date | None = None
    previous_period_label: str | None = None


class ParticipationExtreme(BaseModel):
    faculty_id: int
    faculty_name: str
    employee_id: str
    department: str
    fdp_count: int
    total_hours: float


class DepartmentPerformanceStat(BaseModel):
    department: str
    faculty_count: int
    participating_faculty: int
    fdp_count: int
    total_hours: float
    avg_fdps_per_faculty: float
    avg_hours_per_faculty: float


class YearPerformanceStat(BaseModel):
    year: int
    fdp_count: int
    total_hours: float
    unique_faculty: int


class CategoryDistributionStat(BaseModel):
    category: str
    fdp_count: int
    total_hours: float
    share_percent: float


class FacultyPerformanceRow(BaseModel):
    faculty_id: int
    faculty_name: str
    employee_id: str
    department: str
    designation: str
    email: str
    total_fdps: int
    total_training_hours: float
    workshops: int
    seminars: int
    conferences: int
    certifications: int
    other_activities: int
    pending_fdps: int = 0
    registration_method: str = "ADMIN_ADDED"
    registered_at: datetime | None = None


class ParticipationTrendPoint(BaseModel):
    period: str
    label: str
    fdp_count: int
    total_hours: float


class MonthCategoryStat(BaseModel):
    category: str
    fdp_count: int
    total_hours: float


class MonthPerformanceStat(BaseModel):
    month: int
    month_name: str
    fdp_count: int
    training_hours: float
    categories: list[MonthCategoryStat] = []


class CollegePerformanceAnalyticsResponse(BaseModel):
    institution_name: str
    resolved_period: ResolvedPeriodResponse
    selected_department: str | None = None
    available_departments: list[str]
    available_years: list[int]
    total_faculty: int
    total_approved_fdps: int
    total_training_hours: float
    total_departments: int
    total_faculty_participation: int
    avg_fdps_per_faculty: float
    avg_hours_per_faculty: float
    highest_participation: ParticipationExtreme | None = None
    lowest_participation: ParticipationExtreme | None = None
    department_stats: list[DepartmentPerformanceStat]
    year_stats: list[YearPerformanceStat]
    month_stats: list[MonthPerformanceStat] = []
    category_distribution: list[CategoryDistributionStat]
    faculty_overview: list[FacultyPerformanceRow]
    participation_trends: list[ParticipationTrendPoint]
    calculation_notes: list[str]


class PreviousPeriodComparison(BaseModel):
    previous_period_label: str | None = None
    data_available: bool = False
    previous_fdp_count: int = 0
    previous_training_hours: float = 0.0
    fdp_delta: int = 0
    hours_delta: float = 0.0


class IndividualFdpItem(BaseModel):
    id: int
    program_name: str
    category: str
    organizer: str
    start_date: date
    end_date: date
    year: int
    duration_hours: float
    approval_status: str
    description: str | None = None
    certificate_available: bool = False
    certificate_titles: list[str] = []
    certificate_filenames: list[str] = []


class IndividualActivityItem(BaseModel):
    id: int
    activity_type: str
    title: str
    organization: str
    activity_date: date
    year: int
    duration_hours: float | None = None
    level: str | None = None
    description: str | None = None


class IndividualReportPreviewResponse(BaseModel):
    institution_name: str
    has_logo: bool = False
    resolved_period: ResolvedPeriodResponse
    faculty_id: int
    faculty_name: str
    employee_id: str
    department: str
    designation: str
    email: str
    qualification: str | None = None
    specialization: str | None = None
    has_records: bool
    empty_period_message: str | None = None
    total_fdps: int
    total_training_hours: float
    workshops: int
    seminars: int
    conferences: int
    certifications: int
    pending_fdps: int
    rejected_fdps: int
    total_certificates_uploaded: int = 0
    category_breakdown: list[CategoryDistributionStat]
    year_breakdown: list[YearPerformanceStat]
    month_breakdown: list[MonthPerformanceStat] = []
    participation_trends: list[ParticipationTrendPoint]
    previous_comparison: PreviousPeriodComparison
    strengths: list[str]
    limited_participation_areas: list[str]
    conclusion: str
    fdp_records: list[IndividualFdpItem]
    academic_activities: list[IndividualActivityItem]
    calculation_notes: list[str]
