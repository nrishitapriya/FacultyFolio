from datetime import date, datetime
from io import BytesIO
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
import pandas as pd
from sqlalchemy.orm import Session, joinedload

from app.models.faculty import Faculty
from app.models.fdp_record import FDPRecord
from app.schemas.analytics import (
    CollegePerformanceAnalyticsResponse,
    IndividualReportPreviewResponse,
)


def safe_file_token(raw: str) -> str:
    cleaned = "".join(ch if ch.isalnum() else "_" for ch in (raw or "").strip())
    while "__" in cleaned:
        cleaned = cleaned.replace("__", "_")
    return cleaned.strip("_") or "Report"


def build_report_filename(faculty_name: str, employee_id: str, ext: str) -> str:
    name_part = safe_file_token(faculty_name)
    emp_part = safe_file_token(employee_id)
    return f"{name_part}_{emp_part}_Individual_Report.{ext}"


def _style_worksheet(ws, title: str, subtitle: str | None = None, header_row: int = 4) -> None:
    ws.insert_rows(1, amount=header_row - 1)
    ws["A1"] = title
    ws["A1"].font = Font(name="Calibri", size=14, bold=True, color="0F172A")
    if subtitle:
        ws["A2"] = subtitle
        ws["A2"].font = Font(name="Calibri", size=10, italic=True, color="475569")

    header_fill = PatternFill(start_color="0369A1", end_color="0369A1", fill_type="solid")
    header_font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")

    max_col = ws.max_column or 1
    max_row = ws.max_row or header_row

    for col_idx in range(1, max_col + 1):
        cell = ws.cell(row=header_row, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)

    for row_idx in range(header_row + 1, max_row + 1):
        for col_idx in range(1, max_col + 1):
            c = ws.cell(row=row_idx, column=col_idx)
            c.alignment = Alignment(vertical="top", wrap_text=True)
            if isinstance(c.value, (date, datetime)):
                c.number_format = "yyyy-mm-dd"

    if max_row >= header_row and max_col >= 1:
        ws.auto_filter.ref = f"A{header_row}:{get_column_letter(max_col)}{max_row}"
    ws.freeze_panes = f"A{header_row + 1}"

    for col_idx in range(1, max_col + 1):
        col_letter = get_column_letter(col_idx)
        max_len = 12
        for row_idx in range(header_row, max_row + 1):
            val = ws.cell(row=row_idx, column=col_idx).value
            if val is not None:
                max_len = max(max_len, min(len(str(val)) + 4, 48))
        ws.column_dimensions[col_letter].width = max_len


def build_individual_excel_report(
    report: IndividualReportPreviewResponse,
) -> tuple[bytes, str]:
    """Generate a formatted individual faculty Excel workbook using Pandas + OpenPyXL."""
    buffer = BytesIO()
    generated_at = datetime.now().strftime("%Y-%m-%d %H:%M")

    summary_rows = [
        {"Section": "Institution", "Field": "Institution Name", "Value": report.institution_name},
        {"Section": "Scope", "Field": "Report Period", "Value": report.resolved_period.period_label},
        {"Section": "Scope", "Field": "Generated On", "Value": generated_at},
        {"Section": "Profile", "Field": "Faculty Name", "Value": report.faculty_name},
        {"Section": "Profile", "Field": "Employee ID", "Value": report.employee_id},
        {"Section": "Profile", "Field": "Department", "Value": report.department},
        {"Section": "Profile", "Field": "Designation", "Value": report.designation},
        {"Section": "Profile", "Field": "Email", "Value": report.email},
        {"Section": "Performance", "Field": "Total Approved FDPs", "Value": report.total_fdps},
        {"Section": "Performance", "Field": "Total Training Hours", "Value": report.total_training_hours},
        {"Section": "Performance", "Field": "Workshops", "Value": report.workshops},
        {"Section": "Performance", "Field": "Seminars", "Value": report.seminars},
        {"Section": "Performance", "Field": "Conferences", "Value": report.conferences},
        {"Section": "Performance", "Field": "Certifications", "Value": report.certifications},
        {"Section": "Performance", "Field": "Pending FDP Submissions", "Value": report.pending_fdps},
        {
            "Section": "Comparison",
            "Field": f"Previous Period ({report.previous_comparison.previous_period_label or 'N/A'})",
            "Value": (
                f"{report.previous_comparison.previous_fdp_count} FDPs / "
                f"{report.previous_comparison.previous_training_hours} hrs"
                if report.previous_comparison.data_available
                else "No equivalent previous period records"
            ),
        },
        {"Section": "Summary", "Field": "Conclusion", "Value": report.conclusion},
    ]

    if report.fdp_records:
        fdp_rows = [
            {
                "Program Title": r.program_name,
                "Category": r.category,
                "Organizer / Institution": r.organizer,
                "Start Date": r.start_date,
                "End Date": r.end_date,
                "Duration (Hours)": r.duration_hours,
                "Year": r.year,
                "Approval Status": r.approval_status,
                "Certificate Status": (
                    f"Available: {', '.join(r.certificate_titles or r.certificate_filenames)}"
                    if r.certificate_available
                    else "Not uploaded"
                ),
                "Description / Outcomes": r.description or "Not recorded",
            }
            for r in report.fdp_records
        ]
    else:
        fdp_rows = [
            {
                "Program Title": "No FDP Records Available for the Selected Period.",
                "Category": "",
                "Organizer / Institution": "",
                "Start Date": "",
                "End Date": "",
                "Duration (Hours)": 0,
                "Year": "",
                "Approval Status": "",
                "Certificate Status": "",
                "Description / Outcomes": "",
            }
        ]

    cat_rows = [
        {
            "Category": c.category,
            "FDP Count": c.fdp_count,
            "Total Hours": c.total_hours,
            "Share (%)": c.share_percent,
        }
        for c in report.category_breakdown
    ] or [{"Category": "No records in scope", "FDP Count": 0, "Total Hours": 0.0, "Share (%)": 0.0}]

    yr_rows = [
        {
            "Year": y.year,
            "FDP Count": y.fdp_count,
            "Total Hours": y.total_hours,
        }
        for y in report.year_breakdown
    ] or [{"Year": "N/A", "FDP Count": 0, "Total Hours": 0.0}]

    mo_rows = [
        {
            "Month Order": m.month,
            "Month": m.month_name,
            "Approved FDPs": m.fdp_count,
            "Training Hours": m.training_hours,
            "Categories Breakdown": (
                "; ".join(f"{c.category}: {c.fdp_count} ({c.total_hours} hrs)" for c in m.categories)
                if m.categories
                else "No FDPs"
            ),
        }
        for m in (report.month_breakdown or [])
    ] or [{"Month Order": 1, "Month": "Jan", "Approved FDPs": 0, "Training Hours": 0.0, "Categories Breakdown": "No FDPs"}]

    with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
        pd.DataFrame(summary_rows).to_excel(writer, sheet_name="Summary", index=False)
        pd.DataFrame(fdp_rows).to_excel(writer, sheet_name="FDP Records", index=False)
        pd.DataFrame(cat_rows).to_excel(writer, sheet_name="Category Analysis", index=False)
        pd.DataFrame(mo_rows).to_excel(writer, sheet_name="Month-wise Analysis", index=False)
        pd.DataFrame(yr_rows).to_excel(writer, sheet_name="Year-wise Analysis", index=False)

        sub = f"{report.institution_name} | {report.faculty_name} ({report.employee_id}) | {report.resolved_period.period_label}"
        _style_worksheet(writer.sheets["Summary"], "Individual Faculty Performance Summary", sub)
        _style_worksheet(writer.sheets["FDP Records"], "Approved FDP Participation Records", sub)
        _style_worksheet(writer.sheets["Category Analysis"], "Category-wise FDP Distribution", sub)
        _style_worksheet(writer.sheets["Month-wise Analysis"], "Month-wise FDP Participation (Jan-Dec)", sub)
        _style_worksheet(writer.sheets["Year-wise Analysis"], "Year-wise FDP Participation", sub)

    filename = build_report_filename(report.faculty_name, report.employee_id, "xlsx")
    return buffer.getvalue(), filename


def build_consolidated_excel_report(
    analytics: CollegePerformanceAnalyticsResponse,
    db: Session,
    *,
    faculty_ids: list[int] | None = None,
) -> tuple[bytes, str]:
    """Generate a 6-sheet consolidated Department or College-wide Excel workbook."""
    buffer = BytesIO()
    generated_at = datetime.now().strftime("%Y-%m-%d %H:%M")
    scope_name = (
        f"{analytics.selected_department} Department"
        if analytics.selected_department
        else "College-Wide"
    )
    subtitle = (
        f"{analytics.institution_name} | {scope_name} | "
        f"Period: {analytics.resolved_period.period_label} | Generated: {generated_at}"
    )

    summary_rows = [
        {"Metric": "Institution Name", "Value": analytics.institution_name},
        {"Metric": "Report Scope", "Value": scope_name},
        {"Metric": "Selected Time Period", "Value": analytics.resolved_period.period_label},
        {"Metric": "Total Faculty Members", "Value": analytics.total_faculty},
        {"Metric": "Participating Faculty Members", "Value": analytics.total_faculty_participation},
        {"Metric": "Total Approved FDP Records", "Value": analytics.total_approved_fdps},
        {"Metric": "Total Training Hours", "Value": analytics.total_training_hours},
        {"Metric": "Total Departments", "Value": analytics.total_departments},
        {"Metric": "Average FDPs per Faculty", "Value": analytics.avg_fdps_per_faculty},
        {"Metric": "Average Training Hours per Faculty", "Value": analytics.avg_hours_per_faculty},
        {
            "Metric": "Highest Participation",
            "Value": (
                f"{analytics.highest_participation.faculty_name} ({analytics.highest_participation.employee_id}) - "
                f"{analytics.highest_participation.fdp_count} FDPs, {analytics.highest_participation.total_hours} hrs"
                if analytics.highest_participation
                else "N/A"
            ),
        },
        {
            "Metric": "Lowest Participation",
            "Value": (
                f"{analytics.lowest_participation.faculty_name} ({analytics.lowest_participation.employee_id}) - "
                f"{analytics.lowest_participation.fdp_count} FDPs, {analytics.lowest_participation.total_hours} hrs"
                if analytics.lowest_participation
                else "N/A"
            ),
        },
    ]

    faculty_detail_rows = [
        {
            "Faculty Name": r.faculty_name,
            "Employee ID": r.employee_id,
            "Department": r.department,
            "Designation": r.designation,
            "Email": r.email,
            "Approved FDPs": r.total_fdps,
            "Training Hours": r.total_training_hours,
            "Workshops": r.workshops,
            "Seminars": r.seminars,
            "Conferences": r.conferences,
            "Certifications": r.certifications,
            "Pending FDPs": r.pending_fdps,
        }
        for r in analytics.faculty_overview
    ] or [{"Faculty Name": "No faculty in selected scope", "Employee ID": "", "Department": ""}]

    # Query approved FDPs in exact scope matching analytics
    scoped_ids = [r.faculty_id for r in analytics.faculty_overview]
    if faculty_ids is not None:
        scoped_ids = [fid for fid in scoped_ids if fid in set(faculty_ids)]

    fdp_query = (
        db.query(FDPRecord)
        .options(joinedload(FDPRecord.faculty))
        .filter(FDPRecord.approval_status == "APPROVED")
    )
    if scoped_ids:
        fdp_query = fdp_query.filter(FDPRecord.faculty_id.in_(scoped_ids))
    else:
        fdp_query = fdp_query.filter(FDPRecord.id == -1)

    if analytics.resolved_period.date_from is not None:
        fdp_query = fdp_query.filter(FDPRecord.start_date >= analytics.resolved_period.date_from)
    if analytics.resolved_period.date_to is not None:
        fdp_query = fdp_query.filter(FDPRecord.start_date <= analytics.resolved_period.date_to)

    fdp_items = fdp_query.order_by(FDPRecord.start_date.desc(), FDPRecord.id.desc()).all()
    fdp_rows = [
        {
            "Record ID": rec.id,
            "Faculty Name": rec.faculty.faculty_name if rec.faculty else "",
            "Employee ID": rec.faculty.employee_id if rec.faculty else "",
            "Department": rec.faculty.department if rec.faculty else "",
            "Program Title": rec.program_name,
            "Category": rec.category,
            "Organizer": rec.organizer,
            "Start Date": rec.start_date,
            "End Date": rec.end_date,
            "Duration (Hours)": rec.duration_hours,
            "Year": rec.year,
            "Status": rec.approval_status,
        }
        for rec in fdp_items
    ] or [{"Record ID": "", "Program Title": "No FDP Records Available for the Selected Period."}]

    dept_rows = [
        {
            "Department": d.department,
            "Faculty Count": d.faculty_count,
            "Participating Faculty": d.participating_faculty,
            "Approved FDPs": d.fdp_count,
            "Total Hours": d.total_hours,
            "Avg FDPs / Faculty": d.avg_fdps_per_faculty,
            "Avg Hours / Faculty": d.avg_hours_per_faculty,
        }
        for d in analytics.department_stats
    ] or [{"Department": "N/A", "Faculty Count": 0, "Approved FDPs": 0, "Total Hours": 0.0}]

    yr_rows = [
        {
            "Year": y.year,
            "Approved FDPs": y.fdp_count,
            "Total Hours": y.total_hours,
            "Unique Participating Faculty": y.unique_faculty,
        }
        for y in analytics.year_stats
    ] or [{"Year": "N/A", "Approved FDPs": 0, "Total Hours": 0.0, "Unique Participating Faculty": 0}]

    cat_rows = [
        {
            "Category": c.category,
            "Approved FDPs": c.fdp_count,
            "Total Hours": c.total_hours,
            "Share (%)": c.share_percent,
        }
        for c in analytics.category_distribution
    ] or [{"Category": "N/A", "Approved FDPs": 0, "Total Hours": 0.0, "Share (%)": 0.0}]

    mo_rows = [
        {
            "Month Order": m.month,
            "Month": m.month_name,
            "Approved FDPs": m.fdp_count,
            "Training Hours": m.training_hours,
            "Category Breakdown": (
                "; ".join(f"{c.category}: {c.fdp_count} ({c.total_hours} hrs)" for c in m.categories)
                if m.categories
                else "No FDPs"
            ),
        }
        for m in (analytics.month_stats or [])
    ] or [{"Month Order": 1, "Month": "Jan", "Approved FDPs": 0, "Training Hours": 0.0, "Category Breakdown": "No FDPs"}]

    with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
        pd.DataFrame(summary_rows).to_excel(writer, sheet_name="Summary", index=False)
        pd.DataFrame(faculty_detail_rows).to_excel(writer, sheet_name="Faculty Details", index=False)
        pd.DataFrame(fdp_rows).to_excel(writer, sheet_name="FDP Records", index=False)
        pd.DataFrame(dept_rows).to_excel(writer, sheet_name="Department Analysis", index=False)
        pd.DataFrame(mo_rows).to_excel(writer, sheet_name="Month-wise Analysis", index=False)
        pd.DataFrame(yr_rows).to_excel(writer, sheet_name="Year-wise Analysis", index=False)
        pd.DataFrame(cat_rows).to_excel(writer, sheet_name="Category Analysis", index=False)

        _style_worksheet(writer.sheets["Summary"], f"{scope_name} Performance Summary", subtitle)
        _style_worksheet(writer.sheets["Faculty Details"], "Faculty-wise Performance Comparison", subtitle)
        _style_worksheet(writer.sheets["FDP Records"], "Approved FDP Participation Register", subtitle)
        _style_worksheet(writer.sheets["Department Analysis"], "Department-wise Analysis", subtitle)
        _style_worksheet(writer.sheets["Month-wise Analysis"], "Month-wise FDP Analysis (Jan-Dec)", subtitle)
        _style_worksheet(writer.sheets["Year-wise Analysis"], "Year-wise Participation Trends", subtitle)
        _style_worksheet(writer.sheets["Category Analysis"], "Category-wise Distribution", subtitle)

    dept_slug = safe_file_token(analytics.selected_department) if analytics.selected_department else "College"
    filename = f"FDS_{dept_slug}_Consolidated_Report.xlsx"
    return buffer.getvalue(), filename


def _unique_sheet_name(base: str, used: set[str]) -> str:
    clean = "".join("_" if ch in '[]:*?/\\' else ch for ch in base).strip() or "Faculty"
    candidate = clean[:31]
    counter = 2
    while candidate.lower() in {u.lower() for u in used}:
        suffix = f"_{counter}"
        candidate = f"{clean[: 31 - len(suffix)]}{suffix}"
        counter += 1
    used.add(candidate)
    return candidate


def build_combined_faculty_excel_workbook(
    analytics: CollegePerformanceAnalyticsResponse,
    individual_reports: list[IndividualReportPreviewResponse],
) -> tuple[bytes, str]:
    """Build ONE Excel workbook with a Summary sheet plus a dedicated worksheet per selected faculty."""
    buffer = BytesIO()
    generated_at = datetime.now().strftime("%Y-%m-%d %H:%M")
    subtitle = (
        f"{analytics.institution_name} | Selected Faculty: {analytics.total_faculty} | "
        f"Period: {analytics.resolved_period.period_label} | Generated: {generated_at}"
    )

    summary_rows = [
        {
            "Faculty Name": rep.faculty_name,
            "Employee ID": rep.employee_id,
            "Department": rep.department,
            "Designation": rep.designation,
            "Approved FDPs": rep.total_fdps,
            "Training Hours": rep.total_training_hours,
            "Workshops": rep.workshops,
            "Seminars": rep.seminars,
            "Conferences": rep.conferences,
            "Certifications": rep.certifications,
            "Certificates Uploaded": rep.total_certificates_uploaded,
        }
        for rep in individual_reports
    ] or [{"Faculty Name": "No faculty selected"}]

    mo_rows = [
        {
            "Month Order": m.month,
            "Month": m.month_name,
            "Approved FDPs": m.fdp_count,
            "Training Hours": m.training_hours,
        }
        for m in (analytics.month_stats or [])
    ]

    used_sheets = {"Summary", "Month-wise Analysis"}
    with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
        pd.DataFrame(summary_rows).to_excel(writer, sheet_name="Summary", index=False)
        _style_worksheet(writer.sheets["Summary"], "Selected Faculty Combined Summary", subtitle)

        if mo_rows:
            pd.DataFrame(mo_rows).to_excel(writer, sheet_name="Month-wise Analysis", index=False)
            _style_worksheet(
                writer.sheets["Month-wise Analysis"],
                "Month-wise FDP Participation (Jan-Dec)",
                subtitle,
            )

        for rep in individual_reports:
            sheet_name = _unique_sheet_name(f"{rep.employee_id}_{rep.faculty_name}", used_sheets)
            if rep.fdp_records:
                rows = [
                    {
                        "Faculty": f"{rep.faculty_name} ({rep.employee_id})",
                        "Program Title": r.program_name,
                        "Category": r.category,
                        "Organizer": r.organizer,
                        "Start Date": r.start_date,
                        "End Date": r.end_date,
                        "Duration (Hours)": r.duration_hours,
                        "Approval Status": r.approval_status,
                        "Certificate Status": (
                            f"Available: {', '.join(r.certificate_titles or r.certificate_filenames)}"
                            if r.certificate_available
                            else "Not uploaded"
                        ),
                        "Description / Outcomes": r.description or "Not recorded",
                    }
                    for r in rep.fdp_records
                ]
            else:
                rows = [
                    {
                        "Faculty": f"{rep.faculty_name} ({rep.employee_id})",
                        "Program Title": "No FDP Records Available for the Selected Period.",
                        "Category": "",
                        "Organizer": "",
                        "Start Date": "",
                        "End Date": "",
                        "Duration (Hours)": 0,
                        "Approval Status": "",
                        "Certificate Status": "",
                        "Description / Outcomes": "",
                    }
                ]
            pd.DataFrame(rows).to_excel(writer, sheet_name=sheet_name, index=False)
            _style_worksheet(
                writer.sheets[sheet_name],
                f"{rep.faculty_name} ({rep.employee_id}) — {rep.department}",
                f"Total FDPs: {rep.total_fdps} | Hours: {rep.total_training_hours} | Period: {rep.resolved_period.period_label}",
            )

    return buffer.getvalue(), "FacultyFolio_Selected_Faculty_Combined_Report.xlsx"
