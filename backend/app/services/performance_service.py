from calendar import month_abbr, monthrange
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import BusinessValidationError, NotFoundError
from app.models.academic_activity import AcademicActivity, ActivityType
from app.models.faculty import Faculty
from app.models.fdp_record import FDPRecord
from app.schemas.analytics import (
    CategoryDistributionStat,
    CollegePerformanceAnalyticsResponse,
    DepartmentPerformanceStat,
    FacultyPerformanceRow,
    IndividualActivityItem,
    IndividualFdpItem,
    IndividualReportPreviewResponse,
    MonthCategoryStat,
    MonthPerformanceStat,
    ParticipationExtreme,
    ParticipationTrendPoint,
    PreviousPeriodComparison,
    ResolvedPeriodResponse,
    YearPerformanceStat,
)
from app.services.settings_service import (
    compute_academic_year_bounds,
    get_current_academic_start_year,
    get_or_create_institution_settings,
)

CALCULATION_NOTES = [
    "Only APPROVED FDP records are included in completed FDP counts, training hours, averages, and charts.",
    "PENDING and REJECTED FDP submissions are excluded from completed-performance totals and tracked separately.",
    "FDP records are deduplicated by record ID and mapped by start_date so no record is counted twice.",
    "Monthly training hours allocate multi-month FDP durations proportionally by overlapping calendar days so totals reconcile exactly.",
    "Category distribution uses actual category labels recorded in the database without assuming every FDP is a workshop.",
    "Supplementary entries from ACADEMIC_ACTIVITIES matching an approved FDP title and date are excluded to prevent double counting.",
]


@dataclass
class PeriodWindow:
    period_type: str
    period_label: str
    date_from: date | None
    date_to: date | None
    prev_period_label: str | None
    prev_from: date | None
    prev_to: date | None


def resolve_period_filter(
    db: Session,
    period_type: str = "all",
    year: int | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
) -> PeriodWindow:
    """Resolve user-selected period filter into concrete date bounds using configured institution rules."""
    settings_row = get_or_create_institution_settings(db)
    ay_month = settings_row.academic_year_start_month
    ay_day = settings_row.academic_year_start_day
    cur_ay_start = get_current_academic_start_year(ay_month, ay_day)

    ptype = (period_type or "all").strip().lower()

    if ptype == "all" and year is not None:
        ptype = "calendar_year"

    if ptype == "all":
        return PeriodWindow("all", "All Recorded Periods", None, None, None, None, None)

    if ptype == "current_academic_year":
        start, end, label = compute_academic_year_bounds(cur_ay_start, ay_month, ay_day)
        p_start, p_end, p_label = compute_academic_year_bounds(cur_ay_start - 1, ay_month, ay_day)
        return PeriodWindow(
            ptype,
            f"Academic Year {label}",
            start,
            end,
            f"Academic Year {p_label}",
            p_start,
            p_end,
        )

    if ptype == "previous_academic_year":
        target_ay = cur_ay_start - 1
        start, end, label = compute_academic_year_bounds(target_ay, ay_month, ay_day)
        p_start, p_end, p_label = compute_academic_year_bounds(target_ay - 1, ay_month, ay_day)
        return PeriodWindow(
            ptype,
            f"Academic Year {label}",
            start,
            end,
            f"Academic Year {p_label}",
            p_start,
            p_end,
        )

    if ptype == "academic_year":
        target_ay = year if year is not None else cur_ay_start
        start, end, label = compute_academic_year_bounds(target_ay, ay_month, ay_day)
        p_start, p_end, p_label = compute_academic_year_bounds(target_ay - 1, ay_month, ay_day)
        return PeriodWindow(
            ptype,
            f"Academic Year {label}",
            start,
            end,
            f"Academic Year {p_label}",
            p_start,
            p_end,
        )

    if ptype == "calendar_year":
        target_year = year if year is not None else date.today().year
        start = date(target_year, 1, 1)
        end = date(target_year, 12, 31)
        p_start = date(target_year - 1, 1, 1)
        p_end = date(target_year - 1, 12, 31)
        return PeriodWindow(
            ptype,
            f"Calendar Year {target_year}",
            start,
            end,
            f"Calendar Year {target_year - 1}",
            p_start,
            p_end,
        )

    if ptype == "financial_year":
        if not settings_row.enable_financial_year:
            raise BusinessValidationError(
                "Financial Year filtering is disabled in Institution Settings."
            )
        today = date.today()
        default_fy = today.year if today.month >= 4 else today.year - 1
        target_fy = year if year is not None else default_fy
        start = date(target_fy, 4, 1)
        end = date(target_fy + 1, 3, 31)
        p_start = date(target_fy - 1, 4, 1)
        p_end = date(target_fy, 3, 31)
        return PeriodWindow(
            ptype,
            f"Financial Year {target_fy}-{target_fy + 1}",
            start,
            end,
            f"Financial Year {target_fy - 1}-{target_fy}",
            p_start,
            p_end,
        )

    if ptype == "custom":
        if start_date is None or end_date is None:
            raise BusinessValidationError(
                "Both start_date and end_date are required for custom date range filtering."
            )
        if end_date < start_date:
            raise BusinessValidationError("end_date cannot be earlier than start_date.")
        span_days = (end_date - start_date).days
        p_end = start_date - timedelta(days=1)
        p_start = p_end - timedelta(days=span_days)
        return PeriodWindow(
            ptype,
            f"{start_date.isoformat()} to {end_date.isoformat()}",
            start_date,
            end_date,
            f"{p_start.isoformat()} to {p_end.isoformat()}",
            p_start,
            p_end,
        )

    raise BusinessValidationError(f"Unsupported period_type '{period_type}'.")


def _in_window(record_date: date | None, date_from: date | None, date_to: date | None) -> bool:
    if record_date is None:
        return False
    if date_from is not None and record_date < date_from:
        return False
    if date_to is not None and record_date > date_to:
        return False
    return True


def _safe_hours(value: float | int | None) -> float:
    if value is None:
        return 0.0
    try:
        parsed = float(value)
        return parsed if parsed >= 0 else 0.0
    except (TypeError, ValueError):
        return 0.0


def _classify_fdp_category(category: str | None) -> str | None:
    cat = (category or "").strip().lower()
    if "workshop" in cat:
        return "workshops"
    if "seminar" in cat or "webinar" in cat:
        return "seminars"
    if "conference" in cat:
        return "conferences"
    if "certif" in cat:
        return "certifications"
    return None


def _compute_faculty_metrics(
    faculty: Faculty,
    fdps: list[FDPRecord],
    activities: list[AcademicActivity],
    date_from: date | None,
    date_to: date | None,
) -> tuple[FacultyPerformanceRow, list[FDPRecord], list[AcademicActivity], int, int]:
    """Compute exact deduplicated performance metrics for one faculty member within date bounds."""
    seen_fdp_ids: set[int] = set()
    scoped_fdps: list[FDPRecord] = []
    for rec in fdps:
        if rec.id in seen_fdp_ids:
            continue
        if _in_window(rec.start_date, date_from, date_to):
            seen_fdp_ids.add(rec.id)
            scoped_fdps.append(rec)

    approved_fdps = [
        r for r in scoped_fdps if (r.approval_status or "APPROVED").upper() == "APPROVED"
    ]
    pending_count = sum(
        1 for r in scoped_fdps if (r.approval_status or "").upper() == "PENDING"
    )
    rejected_count = sum(
        1 for r in scoped_fdps if (r.approval_status or "").upper() == "REJECTED"
    )

    counts = {
        "workshops": 0,
        "seminars": 0,
        "conferences": 0,
        "certifications": 0,
        "other_activities": 0,
    }

    approved_signatures: set[tuple[str, date | None]] = set()
    for rec in approved_fdps:
        approved_signatures.add((rec.program_name.strip().lower(), rec.start_date))
        bucket = _classify_fdp_category(rec.category)
        if bucket:
            counts[bucket] += 1

    seen_act_ids: set[int] = set()
    non_dup_activities: list[AcademicActivity] = []
    for act in activities:
        if act.id in seen_act_ids:
            continue
        if not _in_window(act.activity_date, date_from, date_to):
            continue
        seen_act_ids.add(act.id)
        sig = (act.title.strip().lower(), act.activity_date)
        if sig in approved_signatures:
            continue
        non_dup_activities.append(act)
        if act.activity_type == ActivityType.WORKSHOP:
            counts["workshops"] += 1
        elif act.activity_type == ActivityType.SEMINAR_WEBINAR:
            counts["seminars"] += 1
        elif act.activity_type == ActivityType.CONFERENCE:
            counts["conferences"] += 1
        elif act.activity_type == ActivityType.CERTIFICATION:
            counts["certifications"] += 1
        else:
            counts["other_activities"] += 1

    total_hours = round(sum(_safe_hours(r.duration_hours) for r in approved_fdps), 2)
    user_acct = getattr(faculty, "user_account", None)
    row = FacultyPerformanceRow(
        faculty_id=faculty.id,
        faculty_name=faculty.faculty_name,
        employee_id=faculty.employee_id,
        department=faculty.department,
        designation=faculty.designation,
        email=faculty.email,
        total_fdps=len(approved_fdps),
        total_training_hours=total_hours,
        workshops=counts["workshops"],
        seminars=counts["seminars"],
        conferences=counts["conferences"],
        certifications=counts["certifications"],
        other_activities=counts["other_activities"],
        pending_fdps=pending_count,
        registration_method=user_acct.registration_method if user_acct else "ADMIN_ADDED",
        registered_at=user_acct.created_at if user_acct else None,
    )
    approved_sorted = sorted(
        approved_fdps, key=lambda r: (r.start_date, r.id), reverse=True
    )
    non_dup_sorted = sorted(
        non_dup_activities, key=lambda a: (a.activity_date, a.id), reverse=True
    )
    return row, approved_sorted, non_dup_sorted, pending_count, rejected_count


def _build_category_year_trends(
    approved_fdps: list[FDPRecord],
) -> tuple[
    list[CategoryDistributionStat],
    list[YearPerformanceStat],
    list[ParticipationTrendPoint],
]:
    total_hours = sum(_safe_hours(r.duration_hours) for r in approved_fdps)

    cat_map: dict[str, dict] = defaultdict(lambda: {"count": 0, "hours": 0.0})
    year_map: dict[int, dict] = defaultdict(
        lambda: {"count": 0, "hours": 0.0, "faculty_ids": set()}
    )
    trend_map: dict[str, dict] = defaultdict(lambda: {"count": 0, "hours": 0.0})

    for rec in approved_fdps:
        hrs = _safe_hours(rec.duration_hours)
        cat_label = rec.category.strip() if rec.category else "Uncategorized"
        cat_map[cat_label]["count"] += 1
        cat_map[cat_label]["hours"] += hrs

        yr = rec.year or (rec.start_date.year if rec.start_date else 0)
        year_map[yr]["count"] += 1
        year_map[yr]["hours"] += hrs
        year_map[yr]["faculty_ids"].add(rec.faculty_id)

        if rec.start_date:
            period_key = rec.start_date.strftime("%Y-%m")
            trend_map[period_key]["count"] += 1
            trend_map[period_key]["hours"] += hrs

    category_stats = [
        CategoryDistributionStat(
            category=cat,
            fdp_count=vals["count"],
            total_hours=round(vals["hours"], 2),
            share_percent=round((vals["hours"] / total_hours) * 100, 1)
            if total_hours > 0
            else round((vals["count"] / len(approved_fdps)) * 100, 1)
            if approved_fdps
            else 0.0,
        )
        for cat, vals in sorted(
            cat_map.items(), key=lambda item: (-item[1]["hours"], item[0])
        )
    ]

    year_stats = [
        YearPerformanceStat(
            year=yr,
            fdp_count=vals["count"],
            total_hours=round(vals["hours"], 2),
            unique_faculty=len(vals["faculty_ids"]),
        )
        for yr, vals in sorted(year_map.items(), key=lambda item: item[0])
    ]

    trends = [
        ParticipationTrendPoint(
            period=period,
            label=period,
            fdp_count=vals["count"],
            total_hours=round(vals["hours"], 2),
        )
        for period, vals in sorted(trend_map.items(), key=lambda item: item[0])
    ]
    return category_stats, year_stats, trends


def _build_month_breakdown(approved_fdps: list[FDPRecord]) -> list[MonthPerformanceStat]:
    """Compute all 12 calendar months with exact FDP counts (by start_date) and proportional daily hours."""
    month_counts: dict[int, int] = defaultdict(int)
    month_hours: dict[int, float] = defaultdict(float)
    month_cat_counts: dict[int, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    month_cat_hours: dict[int, dict[str, float]] = defaultdict(lambda: defaultdict(float))

    for rec in approved_fdps:
        if not rec.start_date:
            continue
        rec_start = rec.start_date
        rec_end = rec.end_date if rec.end_date and rec.end_date >= rec_start else rec_start
        cat_label = rec.category.strip() if rec.category else "Uncategorized"
        hrs = _safe_hours(rec.duration_hours)

        # Attribute FDP participation count once to start_date month (no double counting)
        month_counts[rec_start.month] += 1
        month_cat_counts[rec_start.month][cat_label] += 1

        total_days = max(1, (rec_end - rec_start).days + 1)
        cur_y, cur_m = rec_start.year, rec_start.month
        while (cur_y, cur_m) <= (rec_end.year, rec_end.month):
            m_start = date(cur_y, cur_m, 1)
            m_end = date(cur_y, cur_m, monthrange(cur_y, cur_m)[1])
            overlap_start = max(rec_start, m_start)
            overlap_end = min(rec_end, m_end)
            if overlap_end >= overlap_start:
                overlap_days = (overlap_end - overlap_start).days + 1
                alloc = hrs * (overlap_days / total_days)
                month_hours[cur_m] += alloc
                month_cat_hours[cur_m][cat_label] += alloc
            if cur_m == 12:
                cur_y += 1
                cur_m = 1
            else:
                cur_m += 1

    result: list[MonthPerformanceStat] = []
    for m in range(1, 13):
        cats_in_month = sorted(
            set(month_cat_counts[m].keys()) | set(month_cat_hours[m].keys()),
            key=lambda c: (-month_cat_hours[m][c], c),
        )
        cat_rows = [
            MonthCategoryStat(
                category=c,
                fdp_count=month_cat_counts[m][c],
                total_hours=round(month_cat_hours[m][c], 2),
            )
            for c in cats_in_month
        ]
        result.append(
            MonthPerformanceStat(
                month=m,
                month_name=month_abbr[m],
                fdp_count=month_counts[m],
                training_hours=round(month_hours[m], 2),
                categories=cat_rows,
            )
        )
    return result


def get_college_performance_analytics(
    db: Session,
    *,
    department: str | None = None,
    faculty_ids: list[int] | None = None,
    period_type: str = "all",
    year: int | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    search: str | None = None,
) -> CollegePerformanceAnalyticsResponse:
    """Compute college-wide or department/group analytics strictly from DB records."""
    settings_row = get_or_create_institution_settings(db)
    window = resolve_period_filter(
        db,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )

    all_depts = [
        row[0]
        for row in db.query(Faculty.department)
        .distinct()
        .order_by(Faculty.department.asc())
        .all()
        if row[0]
    ]
    fdp_years = {
        row[0] for row in db.query(FDPRecord.year).distinct().all() if row[0]
    }
    act_years = {
        row[0] for row in db.query(AcademicActivity.year).distinct().all() if row[0]
    }
    available_years = sorted(fdp_years | act_years, reverse=True)

    faculty_query = db.query(Faculty).options(
        joinedload(Faculty.fdp_records),
        joinedload(Faculty.academic_activities),
        joinedload(Faculty.user_account),
    )
    clean_dept = department.strip() if department and department.strip() else None
    if clean_dept:
        faculty_query = faculty_query.filter(
            func.lower(Faculty.department) == clean_dept.lower()
        )
    if faculty_ids:
        faculty_query = faculty_query.filter(Faculty.id.in_(faculty_ids))
    if search and search.strip():
        term = f"%{search.strip()}%"
        faculty_query = faculty_query.filter(
            Faculty.faculty_name.ilike(term)
            | Faculty.employee_id.ilike(term)
            | Faculty.email.ilike(term)
        )

    faculty_list = faculty_query.order_by(
        Faculty.department.asc(), Faculty.faculty_name.asc(), Faculty.id.asc()
    ).all()

    faculty_rows: list[FacultyPerformanceRow] = []
    all_approved_fdps: list[FDPRecord] = []
    dept_bucket: dict[str, dict] = defaultdict(
        lambda: {"faculty_count": 0, "participating": 0, "fdps": 0, "hours": 0.0}
    )

    for fac in faculty_list:
        row, approved_fdps, _acts, _pend, _rej = _compute_faculty_metrics(
            fac,
            fac.fdp_records or [],
            fac.academic_activities or [],
            window.date_from,
            window.date_to,
        )
        faculty_rows.append(row)
        all_approved_fdps.extend(approved_fdps)

        d = dept_bucket[fac.department]
        d["faculty_count"] += 1
        if row.total_fdps > 0:
            d["participating"] += 1
        d["fdps"] += row.total_fdps
        d["hours"] += row.total_training_hours

    total_faculty = len(faculty_rows)
    total_approved_fdps = len(all_approved_fdps)
    total_training_hours = round(sum(r.total_training_hours for r in faculty_rows), 2)
    participating_faculty = sum(1 for r in faculty_rows if r.total_fdps > 0)
    total_departments = len(dept_bucket)

    avg_fdps = round(total_approved_fdps / total_faculty, 2) if total_faculty else 0.0
    avg_hours = round(total_training_hours / total_faculty, 2) if total_faculty else 0.0

    highest_row = (
        max(
            faculty_rows,
            key=lambda r: (r.total_training_hours, r.total_fdps, -r.faculty_id),
        )
        if faculty_rows
        else None
    )
    lowest_row = (
        min(
            faculty_rows,
            key=lambda r: (r.total_training_hours, r.total_fdps, r.faculty_id),
        )
        if faculty_rows
        else None
    )

    highest_participation = (
        ParticipationExtreme(
            faculty_id=highest_row.faculty_id,
            faculty_name=highest_row.faculty_name,
            employee_id=highest_row.employee_id,
            department=highest_row.department,
            fdp_count=highest_row.total_fdps,
            total_hours=highest_row.total_training_hours,
        )
        if highest_row
        else None
    )
    lowest_participation = (
        ParticipationExtreme(
            faculty_id=lowest_row.faculty_id,
            faculty_name=lowest_row.faculty_name,
            employee_id=lowest_row.employee_id,
            department=lowest_row.department,
            fdp_count=lowest_row.total_fdps,
            total_hours=lowest_row.total_training_hours,
        )
        if lowest_row
        else None
    )

    department_stats = [
        DepartmentPerformanceStat(
            department=dept,
            faculty_count=vals["faculty_count"],
            participating_faculty=vals["participating"],
            fdp_count=vals["fdps"],
            total_hours=round(vals["hours"], 2),
            avg_fdps_per_faculty=round(vals["fdps"] / vals["faculty_count"], 2)
            if vals["faculty_count"]
            else 0.0,
            avg_hours_per_faculty=round(vals["hours"] / vals["faculty_count"], 2)
            if vals["faculty_count"]
            else 0.0,
        )
        for dept, vals in sorted(
            dept_bucket.items(), key=lambda item: (-item[1]["hours"], item[0])
        )
    ]

    category_distribution, year_stats, trends = _build_category_year_trends(
        all_approved_fdps
    )
    month_stats = _build_month_breakdown(all_approved_fdps)
    faculty_overview = sorted(
        faculty_rows,
        key=lambda r: (-r.total_training_hours, -r.total_fdps, r.faculty_name),
    )

    return CollegePerformanceAnalyticsResponse(
        institution_name=settings_row.institution_name,
        resolved_period=ResolvedPeriodResponse(
            period_type=window.period_type,
            period_label=window.period_label,
            date_from=window.date_from,
            date_to=window.date_to,
            previous_period_label=window.prev_period_label,
        ),
        selected_department=clean_dept,
        available_departments=all_depts,
        available_years=available_years,
        total_faculty=total_faculty,
        total_approved_fdps=total_approved_fdps,
        total_training_hours=total_training_hours,
        total_departments=total_departments,
        total_faculty_participation=participating_faculty,
        avg_fdps_per_faculty=avg_fdps,
        avg_hours_per_faculty=avg_hours,
        highest_participation=highest_participation,
        lowest_participation=lowest_participation,
        department_stats=department_stats,
        year_stats=year_stats,
        month_stats=month_stats,
        category_distribution=category_distribution,
        faculty_overview=faculty_overview,
        participation_trends=trends,
        calculation_notes=CALCULATION_NOTES,
    )


def build_individual_performance_report_data(
    db: Session,
    faculty_id: int,
    *,
    period_type: str = "all",
    year: int | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
) -> IndividualReportPreviewResponse:
    """Build fact-based individual performance report data for one faculty member."""
    settings_row = get_or_create_institution_settings(db)
    window = resolve_period_filter(
        db,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )

    faculty = (
        db.query(Faculty)
        .options(
            joinedload(Faculty.fdp_records).joinedload(FDPRecord.documents),
            joinedload(Faculty.academic_activities),
            joinedload(Faculty.documents),
        )
        .filter(Faculty.id == faculty_id)
        .first()
    )
    if not faculty:
        raise NotFoundError(f"Faculty member with id={faculty_id} was not found.")

    row, approved_fdps, non_dup_activities, pending_count, rejected_count = (
        _compute_faculty_metrics(
            faculty,
            faculty.fdp_records or [],
            faculty.academic_activities or [],
            window.date_from,
            window.date_to,
        )
    )
    cat_breakdown, yr_breakdown, trends = _build_category_year_trends(approved_fdps)
    month_breakdown = _build_month_breakdown(approved_fdps)

    prev_comparison = PreviousPeriodComparison()
    if window.prev_from is not None and window.prev_to is not None:
        prev_row, _p_fdps, _p_acts, _p_pend, _p_rej = _compute_faculty_metrics(
            faculty,
            faculty.fdp_records or [],
            faculty.academic_activities or [],
            window.prev_from,
            window.prev_to,
        )
        prev_comparison = PreviousPeriodComparison(
            previous_period_label=window.prev_period_label,
            data_available=prev_row.total_fdps > 0,
            previous_fdp_count=prev_row.total_fdps,
            previous_training_hours=prev_row.total_training_hours,
            fdp_delta=row.total_fdps - prev_row.total_fdps,
            hours_delta=round(row.total_training_hours - prev_row.total_training_hours, 2),
        )

    strengths: list[str] = []
    limited_areas: list[str] = []
    has_records = row.total_fdps > 0 or len(non_dup_activities) > 0

    if not approved_fdps:
        limited_areas.append("No approved FDP records found for the selected period.")
    else:
        top_cat = cat_breakdown[0]
        strengths.append(
            f"Completed {row.total_fdps} approved FDP(s) totaling {row.total_training_hours} training hours."
        )
        strengths.append(
            f"Strongest recorded participation category: {top_cat.category} ({top_cat.fdp_count} program(s), {top_cat.total_hours} hrs)."
        )
        if len(yr_breakdown) > 1:
            strengths.append(
                f"Consistent engagement documented across {len(yr_breakdown)} recorded years."
            )
        if prev_comparison.data_available and prev_comparison.hours_delta > 0:
            strengths.append(
                f"Training hours increased by {prev_comparison.hours_delta} hrs compared to {prev_comparison.previous_period_label}."
            )

        if row.workshops == 0:
            limited_areas.append("No workshop records logged in the selected period.")
        if row.conferences == 0:
            limited_areas.append("No conference participation logged in the selected period.")
        if row.certifications == 0:
            limited_areas.append("No certification records logged in the selected period.")
        if row.seminars == 0:
            limited_areas.append("No seminar or webinar records logged in the selected period.")

    if not approved_fdps and not non_dup_activities:
        empty_msg = "No FDP Records Available for the Selected Period."
        conclusion = (
            f"No approved FDP records or academic activities were found for {faculty.faculty_name} "
            f"({faculty.employee_id}) during {window.period_label}."
        )
    else:
        empty_msg = None
        conclusion = (
            f"During {window.period_label}, {faculty.faculty_name} ({faculty.employee_id}, {faculty.department}) "
            f"completed {row.total_fdps} approved FDP(s) accumulating {row.total_training_hours} training hours"
            f"{f' alongside {len(non_dup_activities)} supplementary academic activity record(s)' if non_dup_activities else ''}."
        )

    return IndividualReportPreviewResponse(
        institution_name=settings_row.institution_name,
        has_logo=bool(settings_row.logo_path),
        resolved_period=ResolvedPeriodResponse(
            period_type=window.period_type,
            period_label=window.period_label,
            date_from=window.date_from,
            date_to=window.date_to,
            previous_period_label=window.prev_period_label,
        ),
        faculty_id=faculty.id,
        faculty_name=faculty.faculty_name,
        employee_id=faculty.employee_id,
        department=faculty.department,
        designation=faculty.designation,
        email=faculty.email,
        qualification=faculty.qualification,
        specialization=faculty.specialization,
        has_records=has_records,
        empty_period_message=empty_msg,
        total_fdps=row.total_fdps,
        total_training_hours=row.total_training_hours,
        workshops=row.workshops,
        seminars=row.seminars,
        conferences=row.conferences,
        certifications=row.certifications,
        pending_fdps=pending_count,
        rejected_fdps=rejected_count,
        total_certificates_uploaded=len(faculty.documents or []),
        category_breakdown=cat_breakdown,
        year_breakdown=yr_breakdown,
        month_breakdown=month_breakdown,
        participation_trends=trends,
        previous_comparison=prev_comparison,
        strengths=strengths,
        limited_participation_areas=limited_areas,
        conclusion=conclusion,
        fdp_records=[
            IndividualFdpItem(
                id=r.id,
                program_name=r.program_name,
                category=r.category,
                organizer=r.organizer,
                start_date=r.start_date,
                end_date=r.end_date,
                year=r.year,
                duration_hours=_safe_hours(r.duration_hours),
                approval_status=r.approval_status or "APPROVED",
                description=r.description,
                certificate_available=bool(r.documents),
                certificate_titles=[d.title for d in (r.documents or []) if d.title],
                certificate_filenames=[
                    d.original_filename for d in (r.documents or []) if d.original_filename
                ],
            )
            for r in approved_fdps
        ],
        academic_activities=[
            IndividualActivityItem(
                id=a.id,
                activity_type=(
                    a.activity_type.value
                    if hasattr(a.activity_type, "value")
                    else str(a.activity_type)
                ),
                title=a.title,
                organization=a.organization,
                activity_date=a.activity_date,
                year=a.year,
                duration_hours=a.duration_hours,
                level=a.level,
                description=a.description,
            )
            for a in non_dup_activities
        ],
        calculation_notes=CALCULATION_NOTES,
    )
