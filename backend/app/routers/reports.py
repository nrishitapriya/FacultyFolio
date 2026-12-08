from datetime import date
from fastapi import APIRouter, Depends, Query, Response
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.db.session import get_db
from app.models.user import User
from app.schemas.analytics import IndividualReportPreviewResponse
from app.schemas.report import (
    BulkFinalizeZipRequest,
    BulkItemResult,
    BulkPrepareResponse,
    BulkReportRequest,
    BulkReportResponse,
    ConsolidatedReportRequest,
    GeneratedReportResponse,
)
from app.services import faculty_service, performance_service, report_service

router = APIRouter(prefix="/api/reports", tags=["Reports"])


@router.get(
    "/history",
    response_model=list[GeneratedReportResponse],
    summary="List previously generated reports within caller's RBAC scope",
)
def list_report_history(
    faculty_id: int | None = Query(default=None),
    report_type: str | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    search: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[GeneratedReportResponse]:
    return report_service.list_generated_reports(
        db=db,
        current_user=current_user,
        faculty_id=faculty_id,
        report_type=report_type,
        date_from=date_from,
        date_to=date_to,
        search=search,
    )


@router.get(
    "/individual/{faculty_id}/preview",
    response_model=IndividualReportPreviewResponse,
    summary="Preview detailed individual faculty performance report",
)
def preview_individual_report(
    faculty_id: int,
    period_type: str = Query(default="all"),
    year: int | None = Query(default=None, ge=1950, le=2100),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> IndividualReportPreviewResponse:
    faculty = faculty_service.get_faculty_or_404(db, faculty_id)
    faculty_service.ensure_faculty_read_access(faculty, current_user)
    return performance_service.build_individual_performance_report_data(
        db=db,
        faculty_id=faculty.id,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )


@router.get(
    "/faculty/{faculty_id}/pdf",
    summary="Generate and download an individual faculty PDF performance report",
)
def download_faculty_pdf_report(
    faculty_id: int,
    period_type: str = Query(default="all"),
    year: int | None = Query(default=None, ge=1950, le=2100),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    pdf_bytes, filename = report_service.build_faculty_pdf_report(
        db=db,
        faculty_id=faculty_id,
        current_user=current_user,
        year=year,
        period_type=period_type,
        start_date=start_date,
        end_date=end_date,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get(
    "/faculty/{faculty_id}/excel",
    summary="Generate and download an individual faculty Excel report",
)
def download_faculty_excel_report(
    faculty_id: int,
    period_type: str = Query(default="all"),
    year: int | None = Query(default=None, ge=1950, le=2100),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    xlsx_bytes, filename = report_service.build_faculty_excel_report(
        db=db,
        faculty_id=faculty_id,
        current_user=current_user,
        year=year,
        period_type=period_type,
        start_date=start_date,
        end_date=end_date,
    )
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post(
    "/bulk-individual",
    response_model=BulkReportResponse,
    summary="Generate separate individual PDF/Excel reports and ZIP for selected/department/all faculty (Admin only)",
)
def run_bulk_individual(
    payload: BulkReportRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> BulkReportResponse:
    return report_service.run_bulk_individual_reports(db, payload, admin)


@router.post(
    "/bulk-individual/prepare",
    response_model=BulkPrepareResponse,
    summary="Prepare a bulk individual report batch with verified faculty list (Admin only)",
)
def prepare_bulk_individual(
    payload: BulkReportRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> BulkPrepareResponse:
    return report_service.prepare_bulk_batch(db, payload)


@router.post(
    "/bulk-individual/{batch_id}/faculty/{faculty_id}",
    response_model=BulkItemResult,
    summary="Generate individual report artifact(s) for one faculty in a prepared batch (Admin only)",
)
def generate_bulk_faculty_step(
    batch_id: str,
    faculty_id: int,
    period_type: str = Query(default="all"),
    year: int | None = Query(default=None, ge=1950, le=2100),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    include_pdf: bool = Query(default=True),
    include_excel: bool = Query(default=True),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> BulkItemResult:
    return report_service.generate_bulk_faculty_item(
        db,
        batch_id=batch_id,
        faculty_id=faculty_id,
        admin_user=admin,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
        include_pdf=include_pdf,
        include_excel=include_excel,
    )


@router.post(
    "/bulk-individual/finalize-zip",
    summary="Assemble generated batch reports into a downloadable ZIP archive (Admin only)",
)
def finalize_bulk_zip(
    payload: BulkFinalizeZipRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, int | str | None]:
    zip_report_id, zip_filename = report_service.finalize_bulk_zip(db, payload, admin)
    return {"zip_report_id": zip_report_id, "zip_filename": zip_filename}


@router.get(
    "/consolidated/pdf",
    summary="Generate consolidated Department or College-wide PDF report (Admin only)",
)
def download_consolidated_pdf(
    department: str | None = Query(default=None),
    faculty_ids: str | None = Query(default=None, description="Optional comma-separated faculty IDs."),
    period_type: str = Query(default="all"),
    year: int | None = Query(default=None, ge=1950, le=2100),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    parsed_ids = (
        [int(x.strip()) for x in faculty_ids.split(",") if x.strip().isdigit()]
        if faculty_ids
        else None
    )
    pdf_bytes, filename = report_service.build_consolidated_pdf_report(
        db,
        admin,
        department=department,
        faculty_ids=parsed_ids,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get(
    "/consolidated/excel",
    summary="Generate consolidated Department or College-wide 6-sheet Excel workbook (Admin only)",
)
def download_consolidated_excel(
    department: str | None = Query(default=None),
    faculty_ids: str | None = Query(default=None, description="Optional comma-separated faculty IDs."),
    period_type: str = Query(default="all"),
    year: int | None = Query(default=None, ge=1950, le=2100),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    parsed_ids = (
        [int(x.strip()) for x in faculty_ids.split(",") if x.strip().isdigit()]
        if faculty_ids
        else None
    )
    xlsx_bytes, filename = report_service.build_consolidated_excel_report_file(
        db,
        admin,
        department=department,
        faculty_ids=parsed_ids,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post(
    "/consolidated/pdf",
    summary="Generate ONE consolidated PDF covering all selected, department, or college faculty (Admin only)",
)
def post_consolidated_pdf(
    payload: ConsolidatedReportRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    pdf_bytes, filename = report_service.build_consolidated_pdf_report(
        db,
        admin,
        department=payload.department,
        faculty_ids=payload.faculty_ids,
        scope=payload.scope,
        period_type=payload.period_type,
        year=payload.year,
        start_date=payload.start_date,
        end_date=payload.end_date,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post(
    "/consolidated/excel",
    summary="Generate ONE consolidated 6-sheet Excel workbook covering selected, department, or college faculty (Admin only)",
)
def post_consolidated_excel(
    payload: ConsolidatedReportRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    xlsx_bytes, filename = report_service.build_consolidated_excel_report_file(
        db,
        admin,
        department=payload.department,
        faculty_ids=payload.faculty_ids,
        scope=payload.scope,
        period_type=payload.period_type,
        year=payload.year,
        start_date=payload.start_date,
        end_date=payload.end_date,
    )
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post(
    "/combined-excel",
    summary="Generate ONE combined Excel workbook with separate worksheets per selected faculty (Admin only)",
)
def post_combined_selected_excel(
    payload: ConsolidatedReportRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    xlsx_bytes, filename = report_service.build_combined_selected_excel_workbook_file(
        db,
        admin,
        faculty_ids=payload.faculty_ids,
        department=payload.department,
        period_type=payload.period_type,
        year=payload.year,
        start_date=payload.start_date,
        end_date=payload.end_date,
    )
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get(
    "/{report_id}/download",
    summary="Download a stored PDF, Excel, or ZIP report with RBAC enforcement",
)
def download_stored_report(
    report_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    row, file_path = report_service.get_generated_report_file(db, report_id, current_user)
    fmt = (row.file_format or "PDF").upper()
    media_type = (
        "application/zip"
        if fmt == "ZIP"
        else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        if fmt == "EXCEL"
        else "application/pdf"
    )
    dl_name = row.file_name or file_path.name
    return FileResponse(
        path=str(file_path),
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{dl_name}"'},
    )


@router.post(
    "/{report_id}/retry",
    response_model=GeneratedReportResponse,
    summary="Retry a failed report generation (Admin only)",
)
def retry_generated_report(
    report_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> GeneratedReportResponse:
    return report_service.retry_failed_report(db, report_id, admin)


@router.get(
    "/{report_id}",
    response_model=GeneratedReportResponse,
    summary="View metadata for a previously generated report",
)
def get_report(
    report_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GeneratedReportResponse:
    return report_service.get_generated_report(
        db=db, report_id=report_id, current_user=current_user
    )
