from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.db.session import get_db
from app.models.user import User
from app.schemas.faculty import (
    FacultyCreate,
    FacultyDetailResponse,
    FacultyResponse,
    FacultySelfUpdate,
    FacultyUpdate,
)
from app.services import faculty_service

router = APIRouter(prefix="/api/faculty", tags=["Faculty"])


@router.post(
    "",
    response_model=FacultyResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a new faculty member (Admin only)",
)
def create_faculty(
    payload: FacultyCreate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> FacultyResponse:
    """Register a new faculty profile with a unique employee ID."""
    return faculty_service.create_faculty(db, payload)


@router.get(
    "",
    response_model=list[FacultyResponse],
    summary="List faculty members within caller's role scope",
)
def list_faculty(
    department: str | None = Query(default=None, description="Filter by department."),
    search: str | None = Query(
        default=None, description="Search by name, employee ID, or email."
    ),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[FacultyResponse]:
    """Retrieve faculty profiles permitted for the authenticated user."""
    return faculty_service.get_all_faculty(
        db, current_user=current_user, department=department, search=search
    )


@router.get(
    "/me",
    response_model=FacultyDetailResponse,
    summary="Get authenticated Faculty member's own profile",
)
def get_my_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FacultyDetailResponse:
    """Retrieve the authenticated Faculty user's own profile using JWT identity."""
    return faculty_service.get_my_faculty_profile(db, current_user)


@router.put(
    "/me",
    response_model=FacultyResponse,
    summary="Update authenticated Faculty member's permitted profile fields",
)
def update_my_profile(
    payload: FacultySelfUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FacultyResponse:
    """Update permitted personal/professional details without altering employee_id, department, or role."""
    return faculty_service.update_my_faculty_profile(db, payload, current_user)


@router.get(
    "/{faculty_id}",
    response_model=FacultyDetailResponse,
    summary="View an individual faculty profile",
)
def get_faculty(
    faculty_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FacultyDetailResponse:
    """Retrieve a faculty member's profile and FDP records if authorized."""
    return faculty_service.get_faculty_detail(db, faculty_id, current_user=current_user)


@router.put(
    "/{faculty_id}",
    response_model=FacultyResponse,
    summary="Update a faculty member (Admin only)",
)
def update_faculty(
    faculty_id: int,
    payload: FacultyUpdate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> FacultyResponse:
    """Update one or more fields of an existing faculty profile."""
    return faculty_service.update_faculty(db, faculty_id, payload)


@router.delete(
    "/{faculty_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete a faculty member (Admin only)",
)
def delete_faculty(
    faculty_id: int,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, int | str]:
    """Delete a faculty member and all associated records."""
    faculty_service.delete_faculty(db, faculty_id)
    return {"message": "Faculty member deleted successfully.", "id": faculty_id}
