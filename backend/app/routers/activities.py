from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_roles
from app.db.session import get_db
from app.models.academic_activity import ActivityType
from app.models.user import User, UserRole
from app.schemas.academic_activity import (
    AcademicActivityCreate,
    AcademicActivityResponse,
    AcademicActivityUpdate,
)
from app.services import activity_service

router = APIRouter(prefix="/api/activities", tags=["Academic Activities"])

require_admin_or_faculty = require_roles(UserRole.ADMIN, UserRole.FACULTY)


@router.post(
    "",
    response_model=AcademicActivityResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add an academic achievement or activity",
)
def create_activity(
    payload: AcademicActivityCreate,
    current_user: User = Depends(require_admin_or_faculty),
    db: Session = Depends(get_db),
) -> AcademicActivityResponse:
    return activity_service.create_activity(db, payload, current_user=current_user)


@router.get(
    "",
    response_model=list[AcademicActivityResponse],
    summary="List academic achievements within caller's role scope",
)
def list_activities(
    activity_type: ActivityType | None = Query(default=None),
    year: int | None = Query(default=None),
    faculty_id: int | None = Query(default=None),
    search: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AcademicActivityResponse]:
    return activity_service.list_activities(
        db,
        current_user=current_user,
        activity_type=activity_type,
        year=year,
        faculty_id=faculty_id,
        search=search,
    )


@router.get(
    "/{activity_id}",
    response_model=AcademicActivityResponse,
    summary="View a single academic achievement",
)
def get_activity(
    activity_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AcademicActivityResponse:
    return activity_service.get_activity_by_id(db, activity_id, current_user=current_user)


@router.put(
    "/{activity_id}",
    response_model=AcademicActivityResponse,
    summary="Update an academic achievement",
)
def update_activity(
    activity_id: int,
    payload: AcademicActivityUpdate,
    current_user: User = Depends(require_admin_or_faculty),
    db: Session = Depends(get_db),
) -> AcademicActivityResponse:
    return activity_service.update_activity(
        db, activity_id, payload, current_user=current_user
    )


@router.delete(
    "/{activity_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete an academic achievement",
)
def delete_activity(
    activity_id: int,
    current_user: User = Depends(require_admin_or_faculty),
    db: Session = Depends(get_db),
) -> dict[str, int | str]:
    activity_service.delete_activity(db, activity_id, current_user=current_user)
    return {"message": "Academic activity deleted successfully.", "id": activity_id}
