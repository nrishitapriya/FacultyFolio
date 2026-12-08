from collections import defaultdict
import logging
from groq import Groq
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.generated_report import GeneratedReport
from app.models.user import User
from app.services.faculty_service import get_faculty_detail

logger = logging.getLogger(__name__)


class AiSummaryPreviewResponse(BaseModel):
    """Structured or Groq-generated appraisal summary with server-side RBAC enforcement."""

    faculty_id: int
    faculty_name: str
    employee_id: str
    department: str
    designation: str
    scope_year: int | None = None
    total_fdp_count: int
    total_fdp_hours: float
    total_activities: int = 0
    category_breakdown: list[dict]
    year_breakdown: list[dict]
    activity_breakdown: list[dict] = []
    summary_text: str
    groq_configured: bool
    groq_model: str
    ai_source: str = "structured_fallback"
    used_fallback: bool = False
    model_error: str | None = None
    saved_report_id: int | None = None


def _build_structured_summary(
    detail,
    records: list,
    activities: list,
    categories: list[dict],
    years: list[dict],
    activity_breakdown: list[dict],
    total_hours: float,
    year: int | None,
    tone: str,
) -> str:
    scope_label = f"academic year {year}" if year else "all recorded years"
    top_category = categories[0]["category"] if categories else "N/A"
    cat_line = (
        "; ".join(
            f"{c['category']} ({c['fdp_count']} programs, {c['total_hours']} hrs)"
            for c in categories
        )
        if categories
        else "No FDP records found in the selected scope."
    )
    year_line = (
        " | ".join(
            f"{y['year']}: {y['fdp_count']} program(s), {y['total_hours']} hrs"
            for y in years
        )
        if years
        else ""
    )
    act_line = (
        "; ".join(
            f"{a['activity_type'].replace('_', ' ').title()} ({a['count']})"
            for a in activity_breakdown
        )
        if activity_breakdown
        else "None recorded in scope"
    )

    lines = [
        f"FACULTY APPRAISAL SUMMARY ({tone.upper()})",
        f"Faculty: {detail.faculty_name} ({detail.employee_id})",
        f"Department & Designation: {detail.department} — {detail.designation}",
        f"Scope: {scope_label}",
        "",
        f"Overview: {detail.faculty_name} completed {len(records)} Faculty Development Program(s) totaling {total_hours} hours and logged {len(activities)} additional academic achievement(s).",
        f"FDP Category Breakdown: {cat_line}. Primary focus area: {top_category}.",
    ]
    if year_line:
        lines.append(f"Year-wise FDP Distribution: {year_line}.")
    lines.append(f"Other Academic Contributions: {act_line}.")

    if records:
        lines.append("")
        lines.append("Highlighted Programs:")
        for rec in records[:6]:
            lines.append(
                f"- {rec.program_name} ({rec.category}, {rec.duration_hours} hrs, {rec.organizer}, {rec.year})"
            )

    return "\n".join(lines)


def _generate_with_groq(
    api_key: str,
    model_name: str,
    detail,
    records: list,
    activities: list,
    categories: list[dict],
    years: list[dict],
    total_hours: float,
    year: int | None,
    tone: str,
) -> tuple[str | None, str | None]:
    """Call Groq LLM server-side using the faculty's authorized records only."""
    scope_label = f"academic year {year}" if year else "all recorded years"
    fdp_bullets = "\n".join(
        f"- {r.program_name} | Category: {r.category} | {r.duration_hours} hrs | {r.organizer} | {r.start_date} to {r.end_date} (Year {r.year})"
        for r in records[:25]
    ) or "- None"
    act_bullets = "\n".join(
        f"- [{a.activity_type.value}] {a.title} | {a.organization} | {a.activity_date} (Year {a.year})"
        for a in activities[:25]
    ) or "- None"

    prompt = (
        f"Write a concise, professional academic appraisal summary ({tone} style) for:\n"
        f"Name: {detail.faculty_name} ({detail.employee_id})\n"
        f"Department: {detail.department}\n"
        f"Designation: {detail.designation}\n"
        f"Scope: {scope_label}\n"
        f"Total FDPs: {len(records)}, Total Training Hours: {total_hours}\n"
        f"Category Breakdown: {categories}\n"
        f"Year Breakdown: {years}\n\n"
        f"FDP Programs:\n{fdp_bullets}\n\n"
        f"Other Academic Activities & Achievements:\n{act_bullets}\n\n"
        "Organize with brief sections: Executive Overview, Training & Category Focus, "
        "Academic Contributions, and Appraisal Readiness. Keep factual and grounded strictly in the provided data."
    )

    try:
        client = Groq(api_key=api_key, timeout=15.0, max_retries=0)
        completion = client.chat.completions.create(
            model=model_name,
            messages=[
                {
                    "role": "system",
                    "content": "You are an academic appraisal assistant producing accurate faculty development summaries solely from verified records.",
                },
                {"role": "user", "content": prompt},
            ],
            temperature=0.3,
            max_tokens=2048,
        )
        choice = completion.choices[0] if completion.choices else None
        content = choice.message.content if choice and choice.message else None
        clean = content.strip() if content else ""
        if not clean:
            finish_reason = getattr(choice, "finish_reason", None)
            err = f"Groq model '{model_name}' returned empty content (finish_reason={finish_reason})."
            logger.warning("[Groq Model Error] %s", err)
            return None, err
        return clean, None
    except Exception as exc:
        err = f"Groq model '{model_name}' call failed: {str(exc)[:180]}"
        logger.warning("[Groq Model Error] %s", err)
        return None, err


def build_ai_summary_preview(
    db: Session,
    faculty_id: int,
    current_user: User,
    year: int | None = None,
    tone: str = "appraisal",
    use_groq: bool = False,
    save_history: bool = False,
) -> AiSummaryPreviewResponse:
    """Compile an RBAC-enforced appraisal brief (optionally invoking Groq and saving history)."""
    detail = get_faculty_detail(db, faculty_id, current_user)
    records = (
        [rec for rec in detail.fdp_records if rec.year == year]
        if year is not None
        else detail.fdp_records
    )
    activities = (
        [act for act in detail.academic_activities if act.year == year]
        if year is not None
        else detail.academic_activities
    )

    cat_map: dict[str, dict] = defaultdict(lambda: {"fdp_count": 0, "total_hours": 0.0})
    year_map: dict[int, dict] = defaultdict(lambda: {"fdp_count": 0, "total_hours": 0.0})
    act_map: dict[str, int] = defaultdict(int)
    total_hours = 0.0

    for rec in records:
        hrs = float(rec.duration_hours)
        total_hours += hrs
        cat_map[rec.category]["fdp_count"] += 1
        cat_map[rec.category]["total_hours"] = round(
            cat_map[rec.category]["total_hours"] + hrs, 2
        )
        year_map[rec.year]["fdp_count"] += 1
        year_map[rec.year]["total_hours"] = round(
            year_map[rec.year]["total_hours"] + hrs, 2
        )

    for act in activities:
        act_map[act.activity_type.value] += 1

    categories = sorted(
        [{"category": k, **v} for k, v in cat_map.items()],
        key=lambda item: item["total_hours"],
        reverse=True,
    )
    years = sorted(
        [{"year": k, **v} for k, v in year_map.items()],
        key=lambda item: item["year"],
    )
    activity_breakdown = sorted(
        [{"activity_type": k, "count": v} for k, v in act_map.items()],
        key=lambda item: item["count"],
        reverse=True,
    )

    total_hours = round(total_hours, 2)
    settings = get_settings()
    has_groq = bool(
        settings.groq_api_key
        and settings.groq_api_key.strip()
        and settings.groq_api_key.strip() != "your_groq_api_key_here"
    )

    active_model = settings.resolved_groq_model
    ai_source = "structured_fallback"
    used_fallback = True
    model_error: str | None = None
    summary_text = ""

    if use_groq and has_groq:
        groq_text, model_error = _generate_with_groq(
            api_key=settings.groq_api_key.strip(),
            model_name=active_model,
            detail=detail,
            records=records,
            activities=activities,
            categories=categories,
            years=years,
            total_hours=total_hours,
            year=year,
            tone=tone,
        )
        if groq_text:
            summary_text = groq_text
            ai_source = "groq"
            used_fallback = False
            model_error = None
    elif use_groq and not has_groq:
        model_error = "GROQ_API_KEY is not configured."

    if not summary_text:
        summary_text = _build_structured_summary(
            detail=detail,
            records=records,
            activities=activities,
            categories=categories,
            years=years,
            activity_breakdown=activity_breakdown,
            total_hours=total_hours,
            year=year,
            tone=tone,
        )

    saved_report_id: int | None = None
    if save_history:
        scope_text = f" ({year})" if year else " (All Years)"
        report_row = GeneratedReport(
            faculty_id=detail.id,
            generated_by_user_id=current_user.id,
            report_title=f"{detail.faculty_name} — {tone.title()} AI Summary{scope_text}",
            report_type="AI_APPRAISAL",
            scope_year=year,
            total_fdp_count=len(records),
            total_fdp_hours=total_hours,
            total_activities=len(activities),
            summary_text=summary_text,
            ai_source=ai_source,
            groq_model=active_model if ai_source == "groq" else None,
        )
        db.add(report_row)
        db.commit()
        db.refresh(report_row)
        saved_report_id = report_row.id

    return AiSummaryPreviewResponse(
        faculty_id=detail.id,
        faculty_name=detail.faculty_name,
        employee_id=detail.employee_id,
        department=detail.department,
        designation=detail.designation,
        scope_year=year,
        total_fdp_count=len(records),
        total_fdp_hours=total_hours,
        total_activities=len(activities),
        category_breakdown=categories,
        year_breakdown=years,
        activity_breakdown=activity_breakdown,
        summary_text=summary_text,
        groq_configured=has_groq,
        groq_model=active_model,
        ai_source=ai_source,
        used_fallback=used_fallback,
        model_error=model_error,
        saved_report_id=saved_report_id,
    )
