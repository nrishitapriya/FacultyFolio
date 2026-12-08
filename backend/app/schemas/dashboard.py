from pydantic import BaseModel


class CategoryStat(BaseModel):
    """Aggregated FDP metrics grouped by program category."""

    category: str
    fdp_count: int
    total_hours: float


class YearStat(BaseModel):
    """Aggregated FDP metrics grouped by calendar/academic year."""

    year: int
    fdp_count: int
    total_hours: float


class ActivityTypeStat(BaseModel):
    """Aggregated academic activity counts by type."""

    activity_type: str
    count: int


class DashboardSummaryResponse(BaseModel):
    """Overall system KPIs and category/year/activity breakdowns."""

    total_faculty: int
    total_fdp_count: int
    total_fdp_hours: float
    pending_fdp_count: int = 0
    approved_fdp_count: int = 0
    rejected_fdp_count: int = 0
    total_activities: int = 0
    total_documents: int = 0
    category_stats: list[CategoryStat]
    year_stats: list[YearStat]
    activity_type_stats: list[ActivityTypeStat] = []
