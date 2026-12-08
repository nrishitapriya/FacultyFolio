from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.dashboard import CategoryStat, DashboardSummaryResponse, YearStat
from app.services import dashboard_service

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get(
    "",
    response_model=DashboardSummaryResponse,
    summary="Get role-scoped dashboard KPI summary and statistics",
)
def get_dashboard_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardSummaryResponse:
    """Return total faculty, total FDPs, total hours, and category/year stats within caller's scope."""
    return dashboard_service.get_dashboard_summary(db, current_user=current_user)


@router.get(
    "/categories",
    response_model=list[CategoryStat],
    summary="Get role-scoped category-wise FDP statistics",
)
def get_category_statistics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CategoryStat]:
    """Return FDP count and total hours grouped by category within caller's scope."""
    return dashboard_service.get_category_stats(db, current_user=current_user)


@router.get(
    "/years",
    response_model=list[YearStat],
    summary="Get role-scoped year-wise FDP statistics",
)
def get_year_statistics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[YearStat]:
    """Return FDP count and total hours grouped by year within caller's scope."""
    return dashboard_service.get_year_stats(db, current_user=current_user)
