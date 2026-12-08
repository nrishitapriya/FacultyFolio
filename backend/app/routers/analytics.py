from datetime import date
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin
from app.db.session import get_db
from app.models.user import User
from app.schemas.analytics import CollegePerformanceAnalyticsResponse
from app.services import performance_service

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


@router.get(
    "/performance",
    response_model=CollegePerformanceAnalyticsResponse,
    summary="Get college-wide and department performance analytics (Admin only)",
)
def get_performance_analytics(
    department: str | None = Query(default=None),
    period_type: str = Query(default="all"),
    year: int | None = Query(default=None, ge=1950, le=2100),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    search: str | None = Query(default=None),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> CollegePerformanceAnalyticsResponse:
    """Compute college-wide and department-scoped analytics strictly from approved DB records."""
    return performance_service.get_college_performance_analytics(
        db,
        department=department,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
        search=search,
    )
