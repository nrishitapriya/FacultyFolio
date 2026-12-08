from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.dependencies import ensure_faculty_profile_link, ensure_hod_department
from app.models.academic_activity import AcademicActivity
from app.models.document import Document
from app.models.faculty import Faculty
from app.models.fdp_record import FDPRecord
from app.models.user import User, UserRole
from app.schemas.dashboard import (
    ActivityTypeStat,
    CategoryStat,
    DashboardSummaryResponse,
    YearStat,
)


def _apply_faculty_fk_scope(query, model_cls, current_user: User):
    """Apply role-based scoping to any model carrying faculty_id."""
    if current_user.role == UserRole.HOD.value:
        hod_dept = ensure_hod_department(current_user)
        return query.join(model_cls.faculty).filter(
            func.lower(Faculty.department) == hod_dept.lower()
        )
    if current_user.role == UserRole.FACULTY.value:
        own_faculty_id = ensure_faculty_profile_link(current_user)
        return query.filter(model_cls.faculty_id == own_faculty_id)
    return query


def get_category_stats(db: Session, current_user: User) -> list[CategoryStat]:
    """Aggregate FDP count and total hours grouped by category within user scope."""
    total_hours_expr = func.coalesce(func.sum(FDPRecord.duration_hours), 0.0)
    query = db.query(
        FDPRecord.category,
        func.count(FDPRecord.id).label("fdp_count"),
        total_hours_expr.label("total_hours"),
    )
    query = _apply_faculty_fk_scope(query, FDPRecord, current_user)
    rows = (
        query.group_by(FDPRecord.category)
        .order_by(total_hours_expr.desc(), FDPRecord.category.asc())
        .all()
    )
    return [
        CategoryStat(
            category=row.category,
            fdp_count=row.fdp_count,
            total_hours=round(float(row.total_hours), 2),
        )
        for row in rows
    ]


def get_year_stats(db: Session, current_user: User) -> list[YearStat]:
    """Aggregate FDP count and total hours grouped by year within user scope."""
    query = db.query(
        FDPRecord.year,
        func.count(FDPRecord.id).label("fdp_count"),
        func.coalesce(func.sum(FDPRecord.duration_hours), 0.0).label("total_hours"),
    )
    query = _apply_faculty_fk_scope(query, FDPRecord, current_user)
    rows = query.group_by(FDPRecord.year).order_by(FDPRecord.year.asc()).all()
    return [
        YearStat(
            year=row.year,
            fdp_count=row.fdp_count,
            total_hours=round(float(row.total_hours), 2),
        )
        for row in rows
    ]


def get_activity_type_stats(db: Session, current_user: User) -> list[ActivityTypeStat]:
    """Aggregate academic activity counts by activity_type within user scope."""
    query = db.query(
        AcademicActivity.activity_type,
        func.count(AcademicActivity.id).label("count"),
    )
    query = _apply_faculty_fk_scope(query, AcademicActivity, current_user)
    rows = (
        query.group_by(AcademicActivity.activity_type)
        .order_by(func.count(AcademicActivity.id).desc())
        .all()
    )
    return [
        ActivityTypeStat(activity_type=row.activity_type, count=row.count)
        for row in rows
    ]


def get_dashboard_summary(db: Session, current_user: User) -> DashboardSummaryResponse:
    """Compute KPIs and category/year/activity breakdowns scoped to the user's role."""
    faculty_query = db.query(func.count(Faculty.id))
    if current_user.role == UserRole.HOD.value:
        hod_dept = ensure_hod_department(current_user)
        faculty_query = faculty_query.filter(
            func.lower(Faculty.department) == hod_dept.lower()
        )
    elif current_user.role == UserRole.FACULTY.value:
        own_faculty_id = ensure_faculty_profile_link(current_user)
        faculty_query = faculty_query.filter(Faculty.id == own_faculty_id)

    total_faculty = faculty_query.scalar() or 0

    fdp_query = _apply_faculty_fk_scope(
        db.query(
            func.count(FDPRecord.id),
            func.coalesce(func.sum(FDPRecord.duration_hours), 0.0),
        ),
        FDPRecord,
        current_user,
    )
    fdp_totals = fdp_query.one()

    status_rows = (
        _apply_faculty_fk_scope(
            db.query(FDPRecord.approval_status, func.count(FDPRecord.id)),
            FDPRecord,
            current_user,
        )
        .group_by(FDPRecord.approval_status)
        .all()
    )
    status_counts = {str(status or "APPROVED").upper(): count for status, count in status_rows}

    total_activities = (
        _apply_faculty_fk_scope(
            db.query(func.count(AcademicActivity.id)), AcademicActivity, current_user
        ).scalar()
        or 0
    )
    total_documents = (
        _apply_faculty_fk_scope(
            db.query(func.count(Document.id)), Document, current_user
        ).scalar()
        or 0
    )

    return DashboardSummaryResponse(
        total_faculty=int(total_faculty),
        total_fdp_count=int(fdp_totals[0] or 0),
        total_fdp_hours=round(float(fdp_totals[1] or 0.0), 2),
        pending_fdp_count=int(status_counts.get("PENDING", 0)),
        approved_fdp_count=int(status_counts.get("APPROVED", 0)),
        rejected_fdp_count=int(status_counts.get("REJECTED", 0)),
        total_activities=int(total_activities),
        total_documents=int(total_documents),
        category_stats=get_category_stats(db, current_user),
        year_stats=get_year_stats(db, current_user),
        activity_type_stats=get_activity_type_stats(db, current_user),
    )
