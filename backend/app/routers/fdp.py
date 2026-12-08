from datetime import date
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin, require_roles
from app.db.session import get_db
from app.models.user import User, UserRole
from app.schemas.fdp_record import FDPRecordCreate, FDPRecordResponse, FDPRecordUpdate
from app.services import fdp_service

router = APIRouter(prefix="/api/fdps", tags=["FDP Records"])

require_admin_or_faculty = require_roles(UserRole.ADMIN, UserRole.FACULTY)


@router.post(
    "",
    response_model=FDPRecordResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add an FDP record (Admin or owning Faculty)",
)
def create_fdp_record(
    payload: FDPRecordCreate,
    current_user: User = Depends(require_admin_or_faculty),
    db: Session = Depends(get_db),
) -> FDPRecordResponse:
    """Create a new FDP record; Faculty faculty_id is strictly derived from JWT identity."""
    return fdp_service.create_fdp_record(db, payload, current_user=current_user)


@router.get(
    "",
    response_model=list[FDPRecordResponse],
    summary="List FDP records within caller's role scope",
)
def list_fdp_records(
    category: str | None = Query(default=None, description="Filter by FDP category."),
    year: int | None = Query(default=None, description="Filter by program year."),
    faculty_id: int | None = Query(default=None, description="Filter by faculty ID."),
    approval_status: str | None = Query(default=None, description="Filter by submission status."),
    department: str | None = Query(default=None, description="Filter by faculty department."),
    start_date: date | None = Query(default=None, description="Filter FDPs overlapping from start_date."),
    end_date: date | None = Query(default=None, description="Filter FDPs overlapping through end_date."),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[FDPRecordResponse]:
    """Retrieve FDP records permitted for the authenticated user."""
    return fdp_service.get_all_fdp_records(
        db,
        current_user=current_user,
        category=category,
        year=year,
        faculty_id=faculty_id,
        approval_status=approval_status,
        department=department,
        start_date=start_date,
        end_date=end_date,
    )


@router.get(
    "/faculty/{faculty_id}",
    response_model=list[FDPRecordResponse],
    summary="List FDP records for a specific faculty member",
)
def list_faculty_fdp_records(
    faculty_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[FDPRecordResponse]:
    """Retrieve all FDP records belonging to the specified faculty member if authorized."""
    return fdp_service.get_fdp_records_by_faculty(
        db, faculty_id, current_user=current_user
    )


@router.get(
    "/{record_id}",
    response_model=FDPRecordResponse,
    summary="View a single FDP record",
)
def get_fdp_record(
    record_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FDPRecordResponse:
    """Retrieve details for a single FDP record by ID if authorized."""
    return fdp_service.get_fdp_record_by_id(db, record_id, current_user=current_user)


@router.put(
    "/{record_id}",
    response_model=FDPRecordResponse,
    summary="Update an FDP record (Admin or owning Faculty)",
)
def update_fdp_record(
    record_id: int,
    payload: FDPRecordUpdate,
    current_user: User = Depends(require_admin_or_faculty),
    db: Session = Depends(get_db),
) -> FDPRecordResponse:
    """Update an existing FDP record if owned by caller or caller is Admin."""
    return fdp_service.update_fdp_record(
        db, record_id, payload, current_user=current_user
    )


@router.post(
    "/{record_id}/approve",
    response_model=FDPRecordResponse,
    summary="Approve a Faculty-submitted FDP record (Admin only)",
)
def approve_fdp_record(
    record_id: int,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> FDPRecordResponse:
    return fdp_service.set_fdp_approval_status(db, record_id, "APPROVED")


@router.post(
    "/{record_id}/reject",
    response_model=FDPRecordResponse,
    summary="Reject a Faculty-submitted FDP record (Admin only)",
)
def reject_fdp_record(
    record_id: int,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> FDPRecordResponse:
    return fdp_service.set_fdp_approval_status(db, record_id, "REJECTED")


@router.delete(
    "/{record_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete an FDP record (Admin or owning Faculty)",
)
def delete_fdp_record(
    record_id: int,
    current_user: User = Depends(require_admin_or_faculty),
    db: Session = Depends(get_db),
) -> dict[str, int | str]:
    """Delete an FDP record if owned by caller or caller is Admin."""
    fdp_service.delete_fdp_record(db, record_id, current_user=current_user)
    return {"message": "FDP record deleted successfully.", "id": record_id}
