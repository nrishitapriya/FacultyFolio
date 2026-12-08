from datetime import date, datetime, timezone
from io import BytesIO
from pathlib import Path
import tempfile
import uuid
import zipfile
from xml.sax.saxutils import escape as xml_escape

from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.shapes import Circle, Drawing, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.pdfgen import canvas as pdf_canvas
from reportlab.platypus import (
    Image,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.dependencies import ensure_faculty_profile_link, ensure_hod_department
from app.core.exceptions import BusinessValidationError, ForbiddenError, NotFoundError
from app.models.faculty import Faculty
from app.models.generated_report import GeneratedReport
from app.models.user import User, UserRole
from app.schemas.report import (
    BulkFacultyTarget,
    BulkFinalizeZipRequest,
    BulkItemResult,
    BulkPrepareResponse,
    BulkReportRequest,
    BulkReportResponse,
    GeneratedReportResponse,
)
from app.services import excel_service, performance_service, rag_service, settings_service
from app.services.faculty_service import ensure_faculty_read_access, get_faculty_or_404


def _reports_root() -> Path:
    root = (Path(get_settings().upload_dir).resolve() / "reports").resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def _save_report_bytes(file_name: str, payload: bytes) -> Path:
    reports_dir = _reports_root()
    unique_name = f"{uuid.uuid4().hex[:12]}_{Path(file_name).name}"
    dest = (reports_dir / unique_name).resolve()
    if dest.parent != reports_dir:
        raise BusinessValidationError("Invalid report storage path.")
    dest.write_bytes(payload)
    return dest


def _serialize_report(row: GeneratedReport) -> GeneratedReportResponse:
    has_file = bool(row.storage_path and Path(row.storage_path).exists())
    return GeneratedReportResponse(
        id=row.id,
        batch_id=row.batch_id,
        faculty_id=row.faculty_id,
        faculty_name=row.faculty.faculty_name if row.faculty else None,
        employee_id=row.faculty.employee_id if row.faculty else None,
        department=row.department or (row.faculty.department if row.faculty else None),
        report_title=row.report_title,
        report_type=row.report_type,
        scope_year=row.scope_year,
        period_label=row.period_label,
        date_from=row.date_from,
        date_to=row.date_to,
        file_format=row.file_format or "PDF",
        generation_status=row.generation_status or "COMPLETED",
        file_name=row.file_name,
        has_file=has_file,
        error_message=row.error_message,
        total_fdp_count=row.total_fdp_count,
        total_fdp_hours=row.total_fdp_hours,
        total_activities=row.total_activities,
        summary_text=row.summary_text,
        ai_source=row.ai_source,
        groq_model=row.groq_model,
        created_at=row.created_at,
    )


class _NumberedCanvas(pdf_canvas.Canvas):
    """Canvas adding header, footer, and accurate 'Page X of Y' numbering on every page."""

    def __init__(self, *args, header_title: str = "", institution_name: str = "", **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []
        self._header_title = header_title
        self._institution_name = institution_name

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self._draw_chrome(num_pages)
            super().showPage()
        super().save()

    def _draw_chrome(self, page_count: int) -> None:
        width, height = A4
        self.saveState()
        # Header rule
        self.setStrokeColor(colors.HexColor("#cbd5e1"))
        self.setLineWidth(0.5)
        self.line(0.55 * inch, height - 0.52 * inch, width - 0.55 * inch, height - 0.52 * inch)
        self.setFont("Helvetica", 8)
        self.setFillColor(colors.HexColor("#475569"))
        self.drawString(0.55 * inch, height - 0.44 * inch, self._institution_name[:70])
        self.drawRightString(width - 0.55 * inch, height - 0.44 * inch, self._header_title[:55])

        # Footer rule & page numbers
        self.line(0.55 * inch, 0.52 * inch, width - 0.55 * inch, 0.52 * inch)
        generated_stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
        self.drawString(0.55 * inch, 0.36 * inch, f"Generated on {generated_stamp} | FacultyFolio")
        self.drawRightString(
            width - 0.55 * inch,
            0.36 * inch,
            f"Page {self._pageNumber} of {page_count}",
        )
        self.restoreState()


def _styled_table(rows: list[list], col_widths: list[float]) -> Table:
    table = Table(rows, colWidths=col_widths, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0369a1")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.2),
                ("ALIGN", (0, 0), (-1, -1), "LEFT"),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                ("TOPPADDING", (0, 0), (-1, -1), 4.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 5.5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5.5),
            ]
        )
    )
    return table


def _build_default_brand_emblem() -> Drawing:
    """Clean geometric FacultyFolio vector crest used when no custom college logo is uploaded."""
    emblem = Drawing(44, 44)
    emblem.add(Rect(2, 2, 40, 40, rx=8, ry=8, fillColor=colors.HexColor("#0284c7"), strokeColor=None))
    emblem.add(Circle(34, 34, 6, fillColor=colors.HexColor("#0d9488"), strokeColor=None))
    emblem.add(
        String(
            22,
            16,
            "FF",
            textAnchor="middle",
            fontName="Helvetica-Bold",
            fontSize=15,
            fillColor=colors.white,
        )
    )
    return emblem


def _build_bar_chart(labels: list[str], values: list[float], chart_title: str) -> Drawing | None:
    if not labels or not values or max(values) <= 0:
        return None
    short_labels = [lbl[:12] + ("..." if len(lbl) > 12 else "") for lbl in labels[:12]]
    plot_values = [float(v) for v in values[:12]]

    drawing = Drawing(470, 155)
    drawing.add(
        String(
            10,
            140,
            chart_title,
            fontName="Helvetica-Bold",
            fontSize=9,
            fillColor=colors.HexColor("#0f172a"),
        )
    )
    chart = VerticalBarChart()
    chart.x = 38
    chart.y = 26
    chart.height = 102
    chart.width = 415
    chart.data = [plot_values]
    chart.strokeColor = colors.HexColor("#cbd5e1")
    chart.valueAxis.valueMin = 0
    max_val = max(plot_values)
    chart.valueAxis.valueMax = round(max_val * 1.18, 1) if max_val > 0 else 10
    chart.valueAxis.labels.fontSize = 7
    chart.categoryAxis.categoryNames = short_labels
    chart.categoryAxis.labels.fontSize = 7
    chart.categoryAxis.labels.boxAnchor = "n"
    chart.bars[0].fillColor = colors.HexColor("#0d9488")
    drawing.add(chart)
    return drawing


def _pdf_header_block(
    db: Session,
    institution_name: str,
    report_title: str,
    subtitle: str,
    title_style,
    body_style,
) -> list:
    story: list = []
    logo_cell = None
    try:
        logo_path = settings_service.get_institution_logo_path(db)
        logo_cell = Image(str(logo_path), width=0.65 * inch, height=0.65 * inch, kind="proportional")
    except NotFoundError:
        logo_cell = _build_default_brand_emblem()

    title_para = Paragraph(
        f"<b>{xml_escape(institution_name)}</b><br/>{xml_escape(report_title)}",
        title_style,
    )
    meta_para = Paragraph(xml_escape(subtitle), body_style)

    hdr = Table([[logo_cell, [title_para, meta_para]]], colWidths=[0.8 * inch, 6.1 * inch])
    hdr.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(hdr)
    story.append(Spacer(1, 8))
    return story


def _append_certificate_and_program_summary(story: list, data, section_style, body_style) -> None:
    """Append verified FDP Programs and Certificate Summary grounded solely in DB records."""
    story.append(Paragraph("FDP Programs and Certificate Summary", section_style))
    if not data.fdp_records:
        story.append(
            Paragraph(
                "No FDP programs or uploaded certificates are available for the selected period.",
                body_style,
            )
        )
        return

    rows = [["Program & Organizer", "Duration", "Certificate Status", "Description / Learning Outcomes"]]
    for rec in data.fdp_records:
        days = max(1, (rec.end_date - rec.start_date).days + 1) if rec.end_date and rec.start_date else 1
        cert_info = (
            f"Available: {', '.join(rec.certificate_titles or rec.certificate_filenames)}"
            if rec.certificate_available
            else "Certificate information not available / not uploaded"
        )
        desc_text = rec.description.strip() if rec.description and rec.description.strip() else "Not recorded"
        prog_html = (
            f"<b>{xml_escape(rec.program_name)}</b><br/>"
            f"{xml_escape(rec.category)} | {xml_escape(rec.organizer)}<br/>"
            f"{rec.start_date} to {rec.end_date}"
        )
        rows.append(
            [
                Paragraph(prog_html, body_style),
                f"{rec.duration_hours} hrs ({days}d)",
                Paragraph(xml_escape(cert_info), body_style),
                Paragraph(xml_escape(desc_text), body_style),
            ]
        )
    story.append(_styled_table(rows, [2.1 * inch, 0.9 * inch, 1.75 * inch, 2.15 * inch]))


def _create_individual_pdf_bytes(
    db: Session,
    data,
    summary_text: str | None = None,
) -> tuple[bytes, str]:
    buffer = BytesIO()
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "FdsTitle",
        parent=styles["Heading1"],
        fontSize=14,
        leading=18,
        textColor=colors.HexColor("#0f172a"),
        spaceAfter=3,
    )
    section_style = ParagraphStyle(
        "FdsSection",
        parent=styles["Heading2"],
        fontSize=11,
        textColor=colors.HexColor("#0f766e"),
        spaceBefore=10,
        spaceAfter=5,
    )
    body_style = ParagraphStyle(
        "FdsBody",
        parent=styles["Normal"],
        fontSize=8.8,
        leading=12.5,
        textColor=colors.HexColor("#1e293b"),
    )

    report_title = f"Individual Faculty Performance Report — {data.faculty_name} ({data.employee_id})"
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=0.55 * inch,
        leftMargin=0.55 * inch,
        topMargin=0.72 * inch,
        bottomMargin=0.68 * inch,
        title=report_title,
    )

    subtitle = (
        f"Department: {data.department} | Period: {data.resolved_period.period_label} | "
        f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}"
    )
    story = _pdf_header_block(
        db,
        data.institution_name,
        "Individual Faculty Performance Report",
        subtitle,
        title_style,
        body_style,
    )

    story.append(Paragraph("Faculty Information", section_style))
    profile_rows = [
        ["Field", "Details"],
        ["Faculty Name", data.faculty_name],
        ["Employee ID", data.employee_id],
        ["Department", data.department],
        ["Designation", data.designation],
        ["Email", data.email],
        ["Qualification / Specialization", f"{data.qualification or '—'} / {data.specialization or '—'}"],
    ]
    story.append(_styled_table(profile_rows, [2.1 * inch, 4.8 * inch]))

    story.append(Paragraph("FDP Performance Summary", section_style))
    prev_cmp = data.previous_comparison
    prev_text = (
        f"{prev_cmp.previous_fdp_count} FDPs / {prev_cmp.previous_training_hours} hrs "
        f"(Delta: {prev_cmp.hours_delta:+.2f} hrs)"
        if prev_cmp.data_available
        else f"No equivalent records in {prev_cmp.previous_period_label or 'previous period'}"
    )
    kpi_rows = [
        ["Metric", "Value"],
        ["Total Approved FDPs Attended", str(data.total_fdps)],
        ["Total Training Hours", f"{data.total_training_hours} hrs"],
        ["Workshops / Seminars / Conferences / Certifications", f"{data.workshops} / {data.seminars} / {data.conferences} / {data.certifications}"],
        ["Pending FDP Submissions (Excluded from Totals)", str(data.pending_fdps)],
        [f"Previous Period Comparison ({prev_cmp.previous_period_label or 'N/A'})", prev_text],
    ]
    story.append(_styled_table(kpi_rows, [3.1 * inch, 3.8 * inch]))

    if data.category_breakdown:
        story.append(Paragraph("Category-wise Training Distribution", section_style))
        cat_rows = [["Category", "Program Count", "Total Hours", "Share"]] + [
            [c.category, str(c.fdp_count), f"{c.total_hours} hrs", f"{c.share_percent}%"]
            for c in data.category_breakdown
        ]
        story.append(_styled_table(cat_rows, [2.6 * inch, 1.4 * inch, 1.5 * inch, 1.4 * inch]))
        chart = _build_bar_chart(
            [c.category for c in data.category_breakdown],
            [c.total_hours for c in data.category_breakdown],
            "Training Hours by Category",
        )
        if chart:
            story.append(Spacer(1, 6))
            story.append(chart)

    if data.month_breakdown:
        story.append(Paragraph("Month-wise Participation & Training Hours (Jan–Dec)", section_style))
        mo_rows = [["Month", "Approved FDPs", "Training Hours", "Categories"]] + [
            [
                m.month_name,
                str(m.fdp_count),
                f"{m.training_hours} hrs",
                ", ".join(f"{c.category} ({c.fdp_count})" for c in m.categories) or "—",
            ]
            for m in data.month_breakdown
        ]
        story.append(_styled_table(mo_rows, [0.9 * inch, 1.15 * inch, 1.25 * inch, 3.6 * inch]))
        m_chart = _build_bar_chart(
            [m.month_name for m in data.month_breakdown],
            [m.training_hours for m in data.month_breakdown],
            "Month-wise Training Hours (Jan–Dec)",
        )
        if m_chart:
            story.append(Spacer(1, 6))
            story.append(m_chart)

    if data.year_breakdown:
        story.append(Paragraph("Year-wise Professional Development", section_style))
        yr_rows = [["Year", "Program Count", "Total Hours"]] + [
            [str(y.year), str(y.fdp_count), f"{y.total_hours} hrs"]
            for y in data.year_breakdown
        ]
        story.append(_styled_table(yr_rows, [2.3 * inch, 2.3 * inch, 2.3 * inch]))

    story.append(Paragraph(f"Detailed FDP Records ({len(data.fdp_records)})", section_style))
    if data.fdp_records:
        fdp_rows = [["Program Title", "Category", "Organizer", "Dates", "Hours", "Status"]] + [
            [
                Paragraph(xml_escape(r.program_name), body_style),
                xml_escape(r.category),
                Paragraph(xml_escape(r.organizer), body_style),
                f"{r.start_date} to {r.end_date}",
                f"{r.duration_hours}",
                r.approval_status,
            ]
            for r in data.fdp_records
        ]
        story.append(
            _styled_table(
                fdp_rows,
                [1.85 * inch, 1.0 * inch, 1.25 * inch, 1.3 * inch, 0.65 * inch, 0.85 * inch],
            )
        )
    else:
        story.append(Paragraph("No FDP Records Available for the Selected Period.", body_style))

    _append_certificate_and_program_summary(story, data, section_style, body_style)

    if data.academic_activities:
        story.append(
            Paragraph(f"Supplementary Academic Activities ({len(data.academic_activities)})", section_style)
        )
        act_rows = [["Type", "Title", "Organization", "Date", "Year"]] + [
            [
                a.activity_type.replace("_", " ").title(),
                Paragraph(xml_escape(a.title), body_style),
                Paragraph(xml_escape(a.organization), body_style),
                str(a.activity_date),
                str(a.year),
            ]
            for a in data.academic_activities
        ]
        story.append(_styled_table(act_rows, [1.3 * inch, 2.1 * inch, 1.8 * inch, 1.0 * inch, 0.7 * inch]))

    story.append(Paragraph("RAG-Grounded AI Performance Summary & Conclusion", section_style))
    if data.strengths:
        story.append(Paragraph("<b>Observed Strengths (Verified Database Metrics):</b>", body_style))
        for item in data.strengths:
            story.append(Paragraph(f"• {xml_escape(item)}", body_style))
    if data.limited_participation_areas:
        story.append(Spacer(1, 4))
        story.append(Paragraph("<b>Areas with Limited Participation:</b>", body_style))
        for item in data.limited_participation_areas:
            story.append(Paragraph(f"• {xml_escape(item)}", body_style))
    story.append(Spacer(1, 4))
    story.append(Paragraph(f"<b>Conclusion:</b> {xml_escape(data.conclusion)}", body_style))
    if summary_text:
        story.append(Spacer(1, 6))
        story.append(Paragraph("<b>AI-Generated Interpretation (Grounded in Retrieved Records):</b>", body_style))
        story.append(Paragraph(xml_escape(summary_text).replace("\n", "<br/>"), body_style))

    doc.build(
        story,
        canvasmaker=lambda *args, **kwargs: _NumberedCanvas(
            *args,
            header_title=f"{data.employee_id} - {data.faculty_name}",
            institution_name=data.institution_name,
            **kwargs,
        ),
    )
    pdf_bytes = buffer.getvalue()
    buffer.close()

    filename = excel_service.build_report_filename(data.faculty_name, data.employee_id, "pdf")
    return pdf_bytes, filename


def _record_individual_pdf(
    db: Session,
    faculty_id: int,
    actor_user_id: int | None,
    *,
    period_type: str = "all",
    year: int | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    batch_id: str | None = None,
    report_type: str = "PDF_REPORT",
) -> tuple[bytes, str, GeneratedReport]:
    data = performance_service.build_individual_performance_report_data(
        db,
        faculty_id,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )
    rag_res = rag_service.generate_rag_faculty_summary(
        db,
        faculty_id,
        year=year,
        period_type=period_type,
        start_date=start_date,
        end_date=end_date,
        use_groq=True,
    )
    pdf_bytes, filename = _create_individual_pdf_bytes(db, data, rag_res.summary_text)
    stored_path = _save_report_bytes(filename, pdf_bytes)

    row = GeneratedReport(
        batch_id=batch_id,
        faculty_id=data.faculty_id,
        department=data.department,
        generated_by_user_id=actor_user_id,
        report_title=f"{data.faculty_name} ({data.employee_id}) — Individual Performance PDF",
        report_type=report_type,
        scope_year=year,
        period_label=data.resolved_period.period_label,
        date_from=data.resolved_period.date_from,
        date_to=data.resolved_period.date_to,
        file_format="PDF",
        generation_status="COMPLETED",
        file_name=filename,
        storage_path=str(stored_path),
        total_fdp_count=data.total_fdps,
        total_fdp_hours=data.total_training_hours,
        total_activities=len(data.academic_activities),
        summary_text=data.conclusion,
        ai_source=rag_res.ai_source,
        groq_model=rag_res.groq_model,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return pdf_bytes, filename, row


def _record_individual_excel(
    db: Session,
    faculty_id: int,
    actor_user_id: int | None,
    *,
    period_type: str = "all",
    year: int | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    batch_id: str | None = None,
    report_type: str = "EXCEL_REPORT",
) -> tuple[bytes, str, GeneratedReport]:
    data = performance_service.build_individual_performance_report_data(
        db,
        faculty_id,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )
    xlsx_bytes, filename = excel_service.build_individual_excel_report(data)
    stored_path = _save_report_bytes(filename, xlsx_bytes)

    row = GeneratedReport(
        batch_id=batch_id,
        faculty_id=data.faculty_id,
        department=data.department,
        generated_by_user_id=actor_user_id,
        report_title=f"{data.faculty_name} ({data.employee_id}) — Individual Performance Excel",
        report_type=report_type,
        scope_year=year,
        period_label=data.resolved_period.period_label,
        date_from=data.resolved_period.date_from,
        date_to=data.resolved_period.date_to,
        file_format="EXCEL",
        generation_status="COMPLETED",
        file_name=filename,
        storage_path=str(stored_path),
        total_fdp_count=data.total_fdps,
        total_fdp_hours=data.total_training_hours,
        total_activities=len(data.academic_activities),
        summary_text=data.conclusion,
        ai_source="structured_fallback",
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return xlsx_bytes, filename, row


def build_faculty_pdf_report(
    db: Session,
    faculty_id: int,
    current_user: User,
    year: int | None = None,
    period_type: str = "all",
    start_date: date | None = None,
    end_date: date | None = None,
) -> tuple[bytes, str]:
    """Generate an RBAC-authorized individual faculty performance PDF report."""
    faculty = get_faculty_or_404(db, faculty_id)
    ensure_faculty_read_access(faculty, current_user)
    # Include AI/structured narrative for single individual PDF
    data = performance_service.build_individual_performance_report_data(
        db,
        faculty_id,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )
    rag_res = rag_service.generate_rag_faculty_summary(
        db,
        faculty_id,
        current_user=current_user,
        year=year,
        period_type=period_type,
        start_date=start_date,
        end_date=end_date,
        use_groq=True,
    )
    pdf_bytes, filename = _create_individual_pdf_bytes(db, data, rag_res.summary_text)
    stored_path = _save_report_bytes(filename, pdf_bytes)

    row = GeneratedReport(
        faculty_id=data.faculty_id,
        department=data.department,
        generated_by_user_id=current_user.id,
        report_title=f"{data.faculty_name} — Individual Appraisal PDF ({data.resolved_period.period_label})",
        report_type="PDF_REPORT",
        scope_year=year,
        period_label=data.resolved_period.period_label,
        date_from=data.resolved_period.date_from,
        date_to=data.resolved_period.date_to,
        file_format="PDF",
        generation_status="COMPLETED",
        file_name=filename,
        storage_path=str(stored_path),
        total_fdp_count=data.total_fdps,
        total_fdp_hours=data.total_training_hours,
        total_activities=len(data.academic_activities),
        summary_text=data.conclusion,
        ai_source=rag_res.ai_source,
        groq_model=rag_res.groq_model,
    )
    db.add(row)
    db.commit()
    return pdf_bytes, filename


def build_faculty_excel_report(
    db: Session,
    faculty_id: int,
    current_user: User,
    year: int | None = None,
    period_type: str = "all",
    start_date: date | None = None,
    end_date: date | None = None,
) -> tuple[bytes, str]:
    """Generate an RBAC-authorized individual faculty Excel workbook."""
    faculty = get_faculty_or_404(db, faculty_id)
    ensure_faculty_read_access(faculty, current_user)
    xlsx_bytes, filename, _row = _record_individual_excel(
        db,
        faculty_id,
        current_user.id,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )
    return xlsx_bytes, filename


def _resolve_bulk_targets(db: Session, payload: BulkReportRequest) -> list[Faculty]:
    """Validate and resolve Faculty targets from the database based on Admin scope."""
    query = db.query(Faculty)
    clean_dept = payload.department.strip() if payload.department and payload.department.strip() else None

    if payload.scope == "department":
        if not clean_dept:
            raise BusinessValidationError("department is required for department-wise bulk generation.")
        query = query.filter(func.lower(Faculty.department) == clean_dept.lower())
    elif payload.scope == "selected":
        unique_ids = list(dict.fromkeys(payload.faculty_ids))
        if not unique_ids:
            raise BusinessValidationError("Select at least one faculty member for bulk report generation.")
        query = query.filter(Faculty.id.in_(unique_ids))
        if clean_dept:
            query = query.filter(func.lower(Faculty.department) == clean_dept.lower())
    elif payload.scope == "all":
        if clean_dept:
            query = query.filter(func.lower(Faculty.department) == clean_dept.lower())

    targets = query.order_by(Faculty.department.asc(), Faculty.faculty_name.asc(), Faculty.id.asc()).all()
    if payload.scope == "selected" and len(targets) != len(set(payload.faculty_ids)) and not clean_dept:
        found_ids = {f.id for f in targets}
        missing = [fid for fid in payload.faculty_ids if fid not in found_ids]
        raise NotFoundError(f"Faculty ID(s) not found: {missing}")
    if not targets:
        raise NotFoundError("No eligible faculty members found matching the selected scope.")
    return targets


def prepare_bulk_batch(db: Session, payload: BulkReportRequest) -> BulkPrepareResponse:
    """Validate scope & period and return batch metadata + verified target list."""
    if not payload.include_pdf and not payload.include_excel:
        raise BusinessValidationError("Enable PDF and/or Excel output for bulk generation.")
    window = performance_service.resolve_period_filter(
        db,
        period_type=payload.period_type,
        year=payload.year,
        start_date=payload.start_date,
        end_date=payload.end_date,
    )
    targets = _resolve_bulk_targets(db, payload)
    batch_id = f"bulk_{uuid.uuid4().hex[:12]}"
    return BulkPrepareResponse(
        batch_id=batch_id,
        scope=payload.scope,
        department=payload.department,
        period_label=window.period_label,
        date_from=window.date_from,
        date_to=window.date_to,
        total_selected=len(targets),
        targets=[
            BulkFacultyTarget(
                faculty_id=f.id,
                faculty_name=f.faculty_name,
                employee_id=f.employee_id,
                department=f.department,
                designation=f.designation,
            )
            for f in targets
        ],
    )


def generate_bulk_faculty_item(
    db: Session,
    *,
    batch_id: str,
    faculty_id: int,
    admin_user: User,
    period_type: str = "all",
    year: int | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    include_pdf: bool = True,
    include_excel: bool = True,
) -> BulkItemResult:
    """Generate individual report file(s) for a single faculty inside a bulk batch."""
    faculty = get_faculty_or_404(db, faculty_id)
    try:
        pdf_row = None
        xlsx_row = None
        if include_pdf:
            _b, _fn, pdf_row = _record_individual_pdf(
                db,
                faculty.id,
                admin_user.id,
                period_type=period_type,
                year=year,
                start_date=start_date,
                end_date=end_date,
                batch_id=batch_id,
                report_type="BULK_INDIVIDUAL_PDF",
            )
        if include_excel:
            _b, _fn, xlsx_row = _record_individual_excel(
                db,
                faculty.id,
                admin_user.id,
                period_type=period_type,
                year=year,
                start_date=start_date,
                end_date=end_date,
                batch_id=batch_id,
                report_type="BULK_INDIVIDUAL_EXCEL",
            )
        ref = pdf_row or xlsx_row
        return BulkItemResult(
            faculty_id=faculty.id,
            faculty_name=faculty.faculty_name,
            employee_id=faculty.employee_id,
            department=faculty.department,
            status="COMPLETED",
            pdf_report_id=pdf_row.id if pdf_row else None,
            pdf_filename=pdf_row.file_name if pdf_row else None,
            excel_report_id=xlsx_row.id if xlsx_row else None,
            excel_filename=xlsx_row.file_name if xlsx_row else None,
            fdp_count=ref.total_fdp_count if ref else 0,
            total_hours=ref.total_fdp_hours if ref else 0.0,
        )
    except Exception as exc:
        err_row = GeneratedReport(
            batch_id=batch_id,
            faculty_id=faculty.id,
            department=faculty.department,
            generated_by_user_id=admin_user.id,
            report_title=f"{faculty.faculty_name} ({faculty.employee_id}) — Failed Bulk Individual Report",
            report_type="BULK_INDIVIDUAL_PDF" if include_pdf else "BULK_INDIVIDUAL_EXCEL",
            scope_year=year,
            file_format="PDF" if include_pdf else "EXCEL",
            generation_status="FAILED",
            error_message=str(exc),
            summary_text=f"Report generation failed: {exc}",
        )
        db.add(err_row)
        db.commit()
        return BulkItemResult(
            faculty_id=faculty.id,
            faculty_name=faculty.faculty_name,
            employee_id=faculty.employee_id,
            department=faculty.department,
            status="FAILED",
            error_message=str(exc),
        )


def finalize_bulk_zip(
    db: Session, payload: BulkFinalizeZipRequest, admin_user: User
) -> tuple[int | None, str | None]:
    """Assemble generated batch reports into a single downloadable ZIP file safely using TemporaryDirectory."""
    query = db.query(GeneratedReport).filter(
        GeneratedReport.batch_id == payload.batch_id,
        GeneratedReport.generation_status == "COMPLETED",
    )
    if payload.report_ids:
        query = query.filter(GeneratedReport.id.in_(payload.report_ids))
    rows = query.order_by(GeneratedReport.id.asc()).all()

    if not payload.include_excel:
        rows = [r for r in rows if (r.file_format or "").upper() == "PDF"]

    files_to_zip: list[tuple[str, Path]] = []
    seen_names: set[str] = set()
    reports_root = _reports_root()
    for row in rows:
        if not row.storage_path or not row.file_name:
            continue
        p = Path(row.storage_path).resolve()
        if p.parent == reports_root and p.exists():
            arc_name = row.file_name
            if arc_name in seen_names:
                arc_name = f"{row.id}_{arc_name}"
            seen_names.add(arc_name)
            files_to_zip.append((arc_name, p))

    if not files_to_zip:
        return None, None

    scope_tag = (
        excel_service.safe_file_token(payload.department)
        if payload.department
        else ("College_All_Faculty" if payload.scope == "all" else "Selected_Faculty")
    )
    zip_filename = f"FDS_Bulk_Individual_Reports_{scope_tag}_{payload.batch_id[-6:]}.zip"

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_zip = Path(tmp_dir) / zip_filename
        with zipfile.ZipFile(tmp_zip, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
            for arc_name, src_path in files_to_zip:
                zf.write(src_path, arcname=arc_name)
        zip_bytes = tmp_zip.read_bytes()

    stored_zip = _save_report_bytes(zip_filename, zip_bytes)
    zip_row = GeneratedReport(
        batch_id=payload.batch_id,
        faculty_id=None,
        department=payload.department,
        generated_by_user_id=admin_user.id,
        report_title=f"Bulk Individual Reports ZIP ({scope_tag}) — {len(files_to_zip)} file(s)",
        report_type="BULK_ZIP",
        period_label=payload.period_label,
        date_from=payload.date_from,
        date_to=payload.date_to,
        file_format="ZIP",
        generation_status="COMPLETED",
        file_name=zip_filename,
        storage_path=str(stored_zip),
        total_fdp_count=sum(r.total_fdp_count for r in rows if r.file_format == "PDF"),
        total_fdp_hours=round(sum(r.total_fdp_hours for r in rows if r.file_format == "PDF"), 2),
        total_activities=sum(r.total_activities for r in rows if r.file_format == "PDF"),
        summary_text=(
            f"Bulk archive containing {len(files_to_zip)} individual faculty report file(s) "
            f"for {payload.period_label}."
        ),
        ai_source="structured_fallback",
    )
    db.add(zip_row)
    db.commit()
    db.refresh(zip_row)
    return zip_row.id, zip_filename


def run_bulk_individual_reports(
    db: Session, payload: BulkReportRequest, admin_user: User
) -> BulkReportResponse:
    """Atomic Admin-only bulk generation creating separate PDFs, Excel files, and one ZIP."""
    prep = prepare_bulk_batch(db, payload)
    items: list[BulkItemResult] = []
    report_ids: list[int] = []
    for target in prep.targets:
        res = generate_bulk_faculty_item(
            db,
            batch_id=prep.batch_id,
            faculty_id=target.faculty_id,
            admin_user=admin_user,
            period_type=payload.period_type,
            year=payload.year,
            start_date=payload.start_date,
            end_date=payload.end_date,
            include_pdf=payload.include_pdf,
            include_excel=payload.include_excel,
        )
        items.append(res)
        if res.pdf_report_id:
            report_ids.append(res.pdf_report_id)
        if res.excel_report_id:
            report_ids.append(res.excel_report_id)

    zip_report_id, zip_filename = finalize_bulk_zip(
        db,
        BulkFinalizeZipRequest(
            batch_id=prep.batch_id,
            scope=prep.scope,
            department=prep.department,
            period_label=prep.period_label,
            date_from=prep.date_from,
            date_to=prep.date_to,
            report_ids=report_ids,
            include_excel=payload.include_excel,
        ),
        admin_user=admin_user,
    )

    success_count = sum(1 for item in items if item.status == "COMPLETED")
    failed_count = sum(1 for item in items if item.status == "FAILED")

    return BulkReportResponse(
        batch_id=prep.batch_id,
        scope=prep.scope,
        department=prep.department,
        period_label=prep.period_label,
        date_from=prep.date_from,
        date_to=prep.date_to,
        total_selected=prep.total_selected,
        generated_count=len(items),
        remaining_count=0,
        success_count=success_count,
        failed_count=failed_count,
        zip_report_id=zip_report_id,
        zip_filename=zip_filename,
        items=items,
    )


def build_consolidated_pdf_report(
    db: Session,
    admin_user: User,
    *,
    department: str | None = None,
    faculty_ids: list[int] | None = None,
    scope: str | None = None,
    period_type: str = "all",
    year: int | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
) -> tuple[bytes, str]:
    """Generate one consolidated PDF containing institutional analytics AND dedicated sections per faculty."""
    if scope == "selected":
        if not faculty_ids:
            raise BusinessValidationError(
                "Select at least one faculty member for consolidated report generation."
            )
    if faculty_ids is not None and len(faculty_ids) > 0:
        unique_ids = list(dict.fromkeys(faculty_ids))
        existing_ids = {
            row[0]
            for row in db.query(Faculty.id).filter(Faculty.id.in_(unique_ids)).all()
        }
        missing = [fid for fid in unique_ids if fid not in existing_ids]
        if missing:
            raise NotFoundError(f"Faculty ID(s) not found: {missing}")

    analytics = performance_service.get_college_performance_analytics(
        db,
        department=department,
        faculty_ids=faculty_ids if faculty_ids else None,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )

    if scope == "selected" and faculty_ids:
        scope_label = f"Selected Faculty ({analytics.total_faculty})"
        report_title = "FacultyFolio — Selected Faculty Combined Report"
        filename = "FacultyFolio_Selected_Faculty_Combined_Report.pdf"
    elif analytics.selected_department:
        scope_label = f"{analytics.selected_department} Department"
        report_title = f"{scope_label} Consolidated Faculty Performance Report"
        dept_slug = excel_service.safe_file_token(analytics.selected_department)
        filename = f"FDS_{dept_slug}_Consolidated_Report.pdf"
    else:
        scope_label = "College-Wide"
        report_title = "College-Wide Consolidated Faculty Performance Report"
        filename = "FDS_College_Consolidated_Report.pdf"

    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=0.55 * inch,
        leftMargin=0.55 * inch,
        topMargin=0.72 * inch,
        bottomMargin=0.68 * inch,
        title=report_title,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("CTitle", parent=styles["Heading1"], fontSize=14, leading=18, textColor=colors.HexColor("#0f172a"))
    section_style = ParagraphStyle("CSection", parent=styles["Heading2"], fontSize=11, textColor=colors.HexColor("#0f766e"), spaceBefore=10, spaceAfter=5)
    body_style = ParagraphStyle("CBody", parent=styles["Normal"], fontSize=8.6, leading=12.2, textColor=colors.HexColor("#1e293b"))

    subtitle = (
        f"Scope: {scope_label} | Period: {analytics.resolved_period.period_label} | "
        f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}"
    )
    story = _pdf_header_block(db, analytics.institution_name, report_title, subtitle, title_style, body_style)

    # Cover Page Table of Contents for multi-faculty combined reports
    if scope == "selected" and analytics.faculty_overview:
        story.append(Paragraph("Report Cover & Table of Contents", section_style))
        story.append(
            Paragraph(
                f"Prepared by <b>{xml_escape(analytics.institution_name)}</b> using FacultyFolio. "
                f"This combined report presents institutional summary metrics for <b>{analytics.total_faculty} selected faculty member(s)</b> "
                f"followed by dedicated individual sections for every selected faculty member.",
                body_style,
            )
        )
        story.append(Spacer(1, 6))
        toc_rows = [["Section", "Faculty Name", "Employee ID", "Department"]] + [
            [
                f"Faculty Section {idx}",
                Paragraph(xml_escape(f.faculty_name), body_style),
                xml_escape(f.employee_id),
                xml_escape(f.department),
            ]
            for idx, f in enumerate(analytics.faculty_overview, start=1)
        ]
        story.append(_styled_table(toc_rows, [1.3 * inch, 2.7 * inch, 1.3 * inch, 1.6 * inch]))
        story.append(PageBreak())

    story.append(Paragraph("Executive Summary", section_style))
    hi = analytics.highest_participation
    lo = analytics.lowest_participation
    kpi_rows = [
        ["Metric", "Value"],
        ["Total Faculty Members in Scope", str(analytics.total_faculty)],
        ["Participating Faculty Members", str(analytics.total_faculty_participation)],
        ["Total Approved FDP Records", str(analytics.total_approved_fdps)],
        ["Total Training Hours", f"{analytics.total_training_hours} hrs"],
        ["Average FDPs per Faculty", str(analytics.avg_fdps_per_faculty)],
        ["Average Training Hours per Faculty", f"{analytics.avg_hours_per_faculty} hrs"],
        [
            "Highest Participation",
            f"{hi.faculty_name} ({hi.employee_id}) — {hi.fdp_count} FDPs / {hi.total_hours} hrs" if hi else "N/A",
        ],
        [
            "Lowest Participation",
            f"{lo.faculty_name} ({lo.employee_id}) — {lo.fdp_count} FDPs / {lo.total_hours} hrs" if lo else "N/A",
        ],
    ]
    story.append(_styled_table(kpi_rows, [2.7 * inch, 4.2 * inch]))

    if analytics.department_stats:
        story.append(Paragraph("Department-wise Performance Comparison", section_style))
        d_rows = [["Department", "Faculty", "Active", "Approved FDPs", "Total Hours", "Avg Hrs/Faculty"]] + [
            [
                d.department,
                str(d.faculty_count),
                str(d.participating_faculty),
                str(d.fdp_count),
                f"{d.total_hours} hrs",
                f"{d.avg_hours_per_faculty} hrs",
            ]
            for d in analytics.department_stats
        ]
        story.append(_styled_table(d_rows, [1.8 * inch, 0.8 * inch, 0.8 * inch, 1.15 * inch, 1.2 * inch, 1.15 * inch]))
        d_chart = _build_bar_chart(
            [d.department for d in analytics.department_stats],
            [d.total_hours for d in analytics.department_stats],
            "Department-wise Training Hours",
        )
        if d_chart:
            story.append(Spacer(1, 6))
            story.append(d_chart)

    if analytics.category_distribution:
        story.append(Paragraph("Category-wise Training Distribution", section_style))
        c_rows = [["Category", "Approved FDPs", "Total Hours", "Share"]] + [
            [c.category, str(c.fdp_count), f"{c.total_hours} hrs", f"{c.share_percent}%"]
            for c in analytics.category_distribution
        ]
        story.append(_styled_table(c_rows, [2.6 * inch, 1.4 * inch, 1.5 * inch, 1.4 * inch]))

    if analytics.month_stats:
        story.append(Paragraph("Month-wise Participation & Training Hours (Jan–Dec)", section_style))
        m_rows = [["Month", "Approved FDPs", "Training Hours", "Top Categories"]] + [
            [
                m.month_name,
                str(m.fdp_count),
                f"{m.training_hours} hrs",
                ", ".join(f"{c.category} ({c.fdp_count})" for c in m.categories[:3]) or "—",
            ]
            for m in analytics.month_stats
        ]
        story.append(_styled_table(m_rows, [0.9 * inch, 1.15 * inch, 1.25 * inch, 3.6 * inch]))
        m_chart = _build_bar_chart(
            [m.month_name for m in analytics.month_stats],
            [m.training_hours for m in analytics.month_stats],
            "Month-wise Approved Training Hours",
        )
        if m_chart:
            story.append(Spacer(1, 6))
            story.append(m_chart)

    if analytics.year_stats:
        story.append(Paragraph("Year-wise Participation Trends", section_style))
        y_rows = [["Year", "Approved FDPs", "Total Hours", "Participating Faculty"]] + [
            [str(y.year), str(y.fdp_count), f"{y.total_hours} hrs", str(y.unique_faculty)]
            for y in analytics.year_stats
        ]
        story.append(_styled_table(y_rows, [1.5 * inch, 1.8 * inch, 1.8 * inch, 1.8 * inch]))

    story.append(Paragraph(f"Faculty-wise Performance Summary ({len(analytics.faculty_overview)})", section_style))
    if analytics.faculty_overview:
        f_rows = [["Faculty Name", "Emp ID", "Department", "FDPs", "Hours", "W/S/Co/Ce"]] + [
            [
                Paragraph(xml_escape(f.faculty_name), body_style),
                xml_escape(f.employee_id),
                xml_escape(f.department),
                str(f.total_fdps),
                f"{f.total_training_hours}",
                f"{f.workshops}/{f.seminars}/{f.conferences}/{f.certifications}",
            ]
            for f in analytics.faculty_overview
        ]
        story.append(_styled_table(f_rows, [2.1 * inch, 0.9 * inch, 1.25 * inch, 0.65 * inch, 0.8 * inch, 1.2 * inch]))
    else:
        story.append(Paragraph("No faculty records found in the selected scope.", body_style))

    # Dedicated individual section with page breaks for EVERY selected faculty member
    for idx, fac_row in enumerate(analytics.faculty_overview, start=1):
        indiv = performance_service.build_individual_performance_report_data(
            db,
            fac_row.faculty_id,
            period_type=period_type,
            year=year,
            start_date=start_date,
            end_date=end_date,
        )
        story.append(PageBreak())
        story.append(
            Paragraph(
                f"Faculty Profile {idx} of {len(analytics.faculty_overview)}: "
                f"{xml_escape(indiv.faculty_name)} ({xml_escape(indiv.employee_id)})",
                section_style,
            )
        )
        story.append(
            Paragraph(
                f"Department: {xml_escape(indiv.department)} | Designation: {xml_escape(indiv.designation)} | "
                f"Email: {xml_escape(indiv.email)} | Period: {xml_escape(indiv.resolved_period.period_label)}",
                body_style,
            )
        )
        story.append(Spacer(1, 5))
        indiv_kpi = [
            ["Approved FDPs", "Total Hours", "Workshops", "Seminars", "Conferences", "Certifications"],
            [
                str(indiv.total_fdps),
                f"{indiv.total_training_hours} hrs",
                str(indiv.workshops),
                str(indiv.seminars),
                str(indiv.conferences),
                str(indiv.certifications),
            ],
        ]
        story.append(_styled_table(indiv_kpi, [1.1 * inch, 1.15 * inch, 1.15 * inch, 1.1 * inch, 1.15 * inch, 1.25 * inch]))
        story.append(Spacer(1, 6))

        if indiv.fdp_records:
            rec_rows = [["Program Title", "Category", "Organizer", "Dates", "Hours", "Status"]] + [
                [
                    Paragraph(xml_escape(r.program_name), body_style),
                    xml_escape(r.category),
                    Paragraph(xml_escape(r.organizer), body_style),
                    f"{r.start_date} to {r.end_date}",
                    f"{r.duration_hours}",
                    r.approval_status,
                ]
                for r in indiv.fdp_records
            ]
            story.append(
                _styled_table(
                    rec_rows,
                    [1.85 * inch, 1.0 * inch, 1.25 * inch, 1.3 * inch, 0.65 * inch, 0.85 * inch],
                )
            )
        else:
            story.append(Paragraph("No FDP Records Available for the Selected Period.", body_style))

        _append_certificate_and_program_summary(story, indiv, section_style, body_style)

        if indiv.academic_activities:
            story.append(Spacer(1, 6))
            story.append(Paragraph(f"Achievements & Supplementary Activities ({len(indiv.academic_activities)})", body_style))
            act_rows = [["Type", "Title", "Organization", "Date", "Year"]] + [
                [
                    a.activity_type.replace("_", " ").title(),
                    Paragraph(xml_escape(a.title), body_style),
                    Paragraph(xml_escape(a.organization), body_style),
                    str(a.activity_date),
                    str(a.year),
                ]
                for a in indiv.academic_activities
            ]
            story.append(_styled_table(act_rows, [1.3 * inch, 2.1 * inch, 1.8 * inch, 1.0 * inch, 0.7 * inch]))

        fac_rag = rag_service.generate_rag_faculty_summary(
            db,
            fac_row.faculty_id,
            year=year,
            period_type=period_type,
            start_date=start_date,
            end_date=end_date,
            use_groq=(len(analytics.faculty_overview) <= 3),
        )
        rag_label = (
            f"RAG AI Performance Summary ({xml_escape(fac_rag.groq_model)})"
            if not fac_rag.used_fallback and fac_rag.groq_model
            else "RAG Grounded Retrieval Fallback Summary (No Groq LLM)"
        )
        story.append(Spacer(1, 6))
        story.append(Paragraph(f"<b>{rag_label}:</b>", body_style))
        story.append(Paragraph(xml_escape(fac_rag.summary_text).replace("\n", "<br/>"), body_style))

    story.append(PageBreak())
    story.append(Paragraph("Conclusion, RAG Institutional Insights & Methodology", section_style))
    conclusion = (
        f"Across {analytics.total_faculty} faculty member(s) in {scope_label} ({analytics.resolved_period.period_label}), "
        f"{analytics.total_faculty_participation} participated in {analytics.total_approved_fdps} approved FDP(s) totaling "
        f"{analytics.total_training_hours} training hours."
    )
    story.append(Paragraph(xml_escape(conclusion), body_style))
    inst_ai_source = "rag_structured_fallback"
    inst_groq_model = None
    try:
        inst_rag = rag_service.generate_rag_college_insights(
            db,
            current_user=admin_user,
            department=department,
            year=year,
            period_type=period_type,
            start_date=start_date,
            end_date=end_date,
            use_groq=True,
        )
        inst_ai_source = inst_rag.ai_source
        inst_groq_model = inst_rag.groq_model
        inst_label = (
            f"RAG Institution-Level Insights ({xml_escape(inst_rag.groq_model)})"
            if not inst_rag.used_fallback and inst_rag.groq_model
            else "RAG Institution-Level Retrieval Fallback Summary"
        )
        story.append(Spacer(1, 6))
        story.append(Paragraph(f"<b>{inst_label}:</b>", body_style))
        story.append(Paragraph(xml_escape(inst_rag.summary_text).replace("\n", "<br/>"), body_style))
    except Exception as exc:
        logger.warning("[Consolidated RAG Error] Unable to generate institutional RAG insights: %s", exc)
    story.append(Spacer(1, 6))
    for note in analytics.calculation_notes:
        story.append(Paragraph(f"• {xml_escape(note)}", body_style))

    doc.build(
        story,
        canvasmaker=lambda *args, **kwargs: _NumberedCanvas(
            *args,
            header_title=scope_label,
            institution_name=analytics.institution_name,
            **kwargs,
        ),
    )
    pdf_bytes = buffer.getvalue()
    buffer.close()

    stored_path = _save_report_bytes(filename, pdf_bytes)
    report_type = "CONSOLIDATED_DEPT" if analytics.selected_department else "CONSOLIDATED_COLLEGE"
    row = GeneratedReport(
        faculty_id=None,
        department=analytics.selected_department,
        generated_by_user_id=admin_user.id,
        report_title=f"{scope_label} Consolidated PDF Report ({analytics.resolved_period.period_label})",
        report_type=report_type,
        scope_year=year,
        period_label=analytics.resolved_period.period_label,
        date_from=analytics.resolved_period.date_from,
        date_to=analytics.resolved_period.date_to,
        file_format="PDF",
        generation_status="COMPLETED",
        file_name=filename,
        storage_path=str(stored_path),
        total_fdp_count=analytics.total_approved_fdps,
        total_fdp_hours=analytics.total_training_hours,
        total_activities=0,
        summary_text=conclusion,
        ai_source=inst_ai_source,
        groq_model=inst_groq_model,
    )
    db.add(row)
    db.commit()
    return pdf_bytes, filename


def build_consolidated_excel_report_file(
    db: Session,
    admin_user: User,
    *,
    department: str | None = None,
    faculty_ids: list[int] | None = None,
    scope: str | None = None,
    period_type: str = "all",
    year: int | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
) -> tuple[bytes, str]:
    """Generate and persist a Department, Selected-Faculty, or College consolidated multi-sheet Excel workbook."""
    if scope == "selected":
        if not faculty_ids:
            raise BusinessValidationError(
                "Select at least one faculty member for consolidated Excel generation."
            )
    if faculty_ids is not None and len(faculty_ids) > 0:
        unique_ids = list(dict.fromkeys(faculty_ids))
        existing_ids = {
            row[0]
            for row in db.query(Faculty.id).filter(Faculty.id.in_(unique_ids)).all()
        }
        missing = [fid for fid in unique_ids if fid not in existing_ids]
        if missing:
            raise NotFoundError(f"Faculty ID(s) not found: {missing}")

    analytics = performance_service.get_college_performance_analytics(
        db,
        department=department,
        faculty_ids=faculty_ids if faculty_ids else None,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )
    xlsx_bytes, filename = excel_service.build_consolidated_excel_report(
        analytics, db, faculty_ids=faculty_ids if faculty_ids else None
    )
    stored_path = _save_report_bytes(filename, xlsx_bytes)
    scope_label = f"{analytics.selected_department} Department" if analytics.selected_department else "College-Wide"
    report_type = "CONSOLIDATED_DEPT" if analytics.selected_department else "CONSOLIDATED_COLLEGE"

    row = GeneratedReport(
        faculty_id=None,
        department=analytics.selected_department,
        generated_by_user_id=admin_user.id,
        report_title=f"{scope_label} Consolidated Excel Workbook ({analytics.resolved_period.period_label})",
        report_type=report_type,
        scope_year=year,
        period_label=analytics.resolved_period.period_label,
        date_from=analytics.resolved_period.date_from,
        date_to=analytics.resolved_period.date_to,
        file_format="EXCEL",
        generation_status="COMPLETED",
        file_name=filename,
        storage_path=str(stored_path),
        total_fdp_count=analytics.total_approved_fdps,
        total_fdp_hours=analytics.total_training_hours,
        total_activities=0,
        summary_text=(
            f"Multi-sheet Excel workbook for {scope_label} covering {analytics.total_faculty} faculty "
            f"and {analytics.total_approved_fdps} approved FDP(s)."
        ),
        ai_source="structured_fallback",
    )
    db.add(row)
    db.commit()
    return xlsx_bytes, filename


def build_combined_selected_excel_workbook_file(
    db: Session,
    admin_user: User,
    *,
    faculty_ids: list[int],
    department: str | None = None,
    period_type: str = "all",
    year: int | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
) -> tuple[bytes, str]:
    """Build ONE Excel workbook containing Summary, Month-wise sheet, and separate worksheet per faculty."""
    if not faculty_ids:
        raise BusinessValidationError("Select at least one faculty member for combined Excel generation.")
    unique_ids = list(dict.fromkeys(faculty_ids))
    analytics = performance_service.get_college_performance_analytics(
        db,
        department=department,
        faculty_ids=unique_ids,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )
    individual_reports = [
        performance_service.build_individual_performance_report_data(
            db,
            fac_row.faculty_id,
            period_type=period_type,
            year=year,
            start_date=start_date,
            end_date=end_date,
        )
        for fac_row in analytics.faculty_overview
    ]
    xlsx_bytes, filename = excel_service.build_combined_faculty_excel_workbook(
        analytics, individual_reports
    )
    stored_path = _save_report_bytes(filename, xlsx_bytes)
    row = GeneratedReport(
        faculty_id=None,
        department=analytics.selected_department,
        generated_by_user_id=admin_user.id,
        report_title=f"Selected Faculty ({analytics.total_faculty}) Combined Excel Workbook ({analytics.resolved_period.period_label})",
        report_type="COMBINED_EXCEL",
        scope_year=year,
        period_label=analytics.resolved_period.period_label,
        date_from=analytics.resolved_period.date_from,
        date_to=analytics.resolved_period.date_to,
        file_format="EXCEL",
        generation_status="COMPLETED",
        file_name=filename,
        storage_path=str(stored_path),
        total_fdp_count=analytics.total_approved_fdps,
        total_fdp_hours=analytics.total_training_hours,
        total_activities=0,
        summary_text=f"Combined multi-worksheet Excel workbook covering {analytics.total_faculty} faculty member(s).",
        ai_source="structured_fallback",
    )
    db.add(row)
    db.commit()
    return xlsx_bytes, filename


def list_generated_reports(
    db: Session,
    current_user: User,
    faculty_id: int | None = None,
    report_type: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    search: str | None = None,
) -> list[GeneratedReportResponse]:
    """List previously generated reports strictly scoped to the caller's RBAC role."""
    query = (
        db.query(GeneratedReport)
        .outerjoin(GeneratedReport.faculty)
        .options(joinedload(GeneratedReport.faculty))
    )

    if current_user.role == UserRole.HOD.value:
        hod_dept = ensure_hod_department(current_user)
        if faculty_id is not None:
            target = get_faculty_or_404(db, faculty_id)
            ensure_faculty_read_access(target, current_user)
        query = query.filter(
            (func.lower(Faculty.department) == hod_dept.lower())
            | (func.lower(GeneratedReport.department) == hod_dept.lower())
        )
    elif current_user.role == UserRole.FACULTY.value:
        own_id = ensure_faculty_profile_link(current_user)
        if faculty_id is not None and faculty_id != own_id:
            raise ForbiddenError("You can only view your own generated reports.")
        query = query.filter(GeneratedReport.faculty_id == own_id)

    if faculty_id is not None:
        query = query.filter(GeneratedReport.faculty_id == faculty_id)
    if report_type and report_type.strip():
        query = query.filter(GeneratedReport.report_type == report_type.strip())
    if date_from is not None:
        start_dt = datetime(date_from.year, date_from.month, date_from.day, tzinfo=timezone.utc)
        query = query.filter(GeneratedReport.created_at >= start_dt)
    if date_to is not None:
        end_dt = datetime(date_to.year, date_to.month, date_to.day, 23, 59, 59, tzinfo=timezone.utc)
        query = query.filter(GeneratedReport.created_at <= end_dt)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            GeneratedReport.report_title.ilike(term)
            | Faculty.faculty_name.ilike(term)
            | Faculty.employee_id.ilike(term)
            | GeneratedReport.department.ilike(term)
        )

    rows = query.order_by(GeneratedReport.created_at.desc(), GeneratedReport.id.desc()).all()
    return [_serialize_report(row) for row in rows]


def _get_authorized_report_row(
    db: Session, report_id: int, current_user: User
) -> GeneratedReport:
    row = (
        db.query(GeneratedReport)
        .options(joinedload(GeneratedReport.faculty))
        .filter(GeneratedReport.id == report_id)
        .first()
    )
    if not row:
        raise NotFoundError(f"Generated report with id={report_id} was not found.")

    if current_user.role == UserRole.ADMIN.value:
        return row
    if current_user.role == UserRole.FACULTY.value:
        own_id = ensure_faculty_profile_link(current_user)
        if row.faculty_id != own_id:
            raise ForbiddenError("You can only access your own generated reports.")
        return row
    if current_user.role == UserRole.HOD.value:
        hod_dept = ensure_hod_department(current_user)
        if row.faculty is not None:
            ensure_faculty_read_access(row.faculty, current_user)
            return row
        if row.department and row.department.strip().lower() == hod_dept.lower():
            return row
        raise ForbiddenError("HODs can only access reports within their assigned department.")
    raise ForbiddenError("Unsupported user role.")


def get_generated_report(
    db: Session, report_id: int, current_user: User
) -> GeneratedReportResponse:
    row = _get_authorized_report_row(db, report_id, current_user)
    return _serialize_report(row)


def get_generated_report_file(
    db: Session, report_id: int, current_user: User
) -> tuple[GeneratedReport, Path]:
    row = _get_authorized_report_row(db, report_id, current_user)
    if not row.storage_path:
        raise NotFoundError("This generated report entry does not have a downloadable file.")
    file_path = Path(row.storage_path).resolve()
    reports_root = _reports_root()
    if file_path.parent != reports_root or not file_path.exists():
        raise NotFoundError("Report file could not be located on the server.")
    return row, file_path


def retry_failed_report(
    db: Session, report_id: int, admin_user: User
) -> GeneratedReportResponse:
    row = _get_authorized_report_row(db, report_id, admin_user)
    if not row.faculty_id:
        raise BusinessValidationError("Retry is supported for individual faculty reports.")
    if (row.file_format or "").upper() == "EXCEL":
        _bytes, filename, updated = _record_individual_excel(
            db,
            row.faculty_id,
            admin_user.id,
            year=row.scope_year,
            batch_id=row.batch_id,
            report_type=row.report_type,
        )
    else:
        _bytes, filename, updated = _record_individual_pdf(
            db,
            row.faculty_id,
            admin_user.id,
            year=row.scope_year,
            batch_id=row.batch_id,
            report_type=row.report_type,
        )
    row.generation_status = "RETRIED"
    row.error_message = None
    db.commit()
    return _serialize_report(
        db.query(GeneratedReport).options(joinedload(GeneratedReport.faculty)).filter(GeneratedReport.id == updated.id).first()
    )
