from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.dependencies import ensure_faculty_profile_link, ensure_hod_department
from app.core.exceptions import (
    BusinessValidationError,
    ForbiddenError,
    NotFoundError,
)
from app.models.academic_activity import AcademicActivity, ActivityType
from app.models.faculty import Faculty
from app.models.user import User, UserRole
from app.schemas.academic_activity import (
    AcademicActivityCreate,
    AcademicActivityResponse,
    AcademicActivityUpdate,
)
from app.schemas.document import DocumentResponse
from app.services.faculty_service import ensure_faculty_read_access, get_faculty_or_404


def _get_activity_or_404(db: Session, activity_id: int) -> AcademicActivity:
    activity = (
        db.query(AcademicActivity)
        .options(joinedload(AcademicActivity.faculty), joinedload(AcademicActivity.documents))
        .filter(AcademicActivity.id == activity_id)
        .first()
    )
    if not activity:
        raise NotFoundError(f"Academic activity with id={activity_id} was not found.")
    return activity


def _serialize_activity(activity: AcademicActivity) -> AcademicActivityResponse:
    faculty_name = activity.faculty.faculty_name if activity.faculty else None
    docs = [
        DocumentResponse(
            id=doc.id,
            faculty_id=doc.faculty_id,
            faculty_name=faculty_name,
            fdp_record_id=doc.fdp_record_id,
            activity_id=doc.activity_id,
            title=doc.title,
            document_type=doc.document_type,
            original_filename=doc.original_filename,
            content_type=doc.content_type,
            file_size_bytes=doc.file_size_bytes,
            uploaded_at=doc.uploaded_at,
        )
        for doc in sorted(activity.documents or [], key=lambda d: d.id, reverse=True)
    ]
    return AcademicActivityResponse(
        id=activity.id,
        faculty_id=activity.faculty_id,
        faculty_name=faculty_name,
        activity_type=ActivityType(activity.activity_type),
        title=activity.title,
        organization=activity.organization,
        role_in_activity=activity.role_in_activity,
        level=activity.level,
        activity_date=activity.activity_date,
        end_date=activity.end_date,
        year=activity.year,
        duration_hours=activity.duration_hours,
        credential_or_doi=activity.credential_or_doi,
        description=activity.description,
        created_at=activity.created_at,
        documents=docs,
    )


def create_activity(
    db: Session, payload: AcademicActivityCreate, current_user: User
) -> AcademicActivityResponse:
    """Create an academic activity/achievement, deriving faculty_id from JWT for Faculty."""
    if current_user.role == UserRole.FACULTY.value:
        own_id = ensure_faculty_profile_link(current_user)
        if payload.faculty_id is not None and payload.faculty_id != own_id:
            raise ForbiddenError("You can only add achievements for your own profile.")
        target_faculty_id = own_id
    elif current_user.role == UserRole.ADMIN.value:
        if payload.faculty_id is None:
            raise BusinessValidationError("faculty_id is required.")
        target_faculty_id = payload.faculty_id
    else:
        raise ForbiddenError("You do not have permission to create academic activities.")

    faculty = get_faculty_or_404(db, target_faculty_id)
    data = payload.model_dump(exclude={"faculty_id"})
    data["activity_type"] = payload.activity_type.value
    activity = AcademicActivity(faculty_id=faculty.id, **data)
    db.add(activity)
    db.commit()
    try:
        from app.services import rag_service

        rag_service.sync_faculty_profile(db, faculty.id)
    except Exception:
        pass
    return _serialize_activity(_get_activity_or_404(db, activity.id))


def list_activities(
    db: Session,
    current_user: User,
    activity_type: ActivityType | None = None,
    year: int | None = None,
    faculty_id: int | None = None,
    search: str | None = None,
) -> list[AcademicActivityResponse]:
    """List academic activities scoped to the caller's role."""
    query = (
        db.query(AcademicActivity)
        .join(AcademicActivity.faculty)
        .options(
            joinedload(AcademicActivity.faculty),
            joinedload(AcademicActivity.documents),
        )
    )

    if current_user.role == UserRole.HOD.value:
        hod_dept = ensure_hod_department(current_user)
        if faculty_id is not None:
            target = get_faculty_or_404(db, faculty_id)
            ensure_faculty_read_access(target, current_user)
        query = query.filter(func.lower(Faculty.department) == hod_dept.lower())
    elif current_user.role == UserRole.FACULTY.value:
        own_id = ensure_faculty_profile_link(current_user)
        if faculty_id is not None and faculty_id != own_id:
            raise ForbiddenError("You can only access your own achievements.")
        query = query.filter(AcademicActivity.faculty_id == own_id)

    if activity_type is not None:
        query = query.filter(AcademicActivity.activity_type == activity_type.value)
    if year is not None:
        query = query.filter(AcademicActivity.year == year)
    if faculty_id is not None:
        query = query.filter(AcademicActivity.faculty_id == faculty_id)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            AcademicActivity.title.ilike(term)
            | AcademicActivity.organization.ilike(term)
            | AcademicActivity.description.ilike(term)
        )

    rows = query.order_by(
        AcademicActivity.year.desc(),
        AcademicActivity.activity_date.desc(),
        AcademicActivity.id.desc(),
    ).all()
    return [_serialize_activity(row) for row in rows]


def get_activity_by_id(
    db: Session, activity_id: int, current_user: User
) -> AcademicActivityResponse:
    activity = _get_activity_or_404(db, activity_id)
    if activity.faculty is None:
        raise NotFoundError(f"Faculty for activity id={activity_id} not found.")
    ensure_faculty_read_access(activity.faculty, current_user)
    return _serialize_activity(activity)


def update_activity(
    db: Session, activity_id: int, payload: AcademicActivityUpdate, current_user: User
) -> AcademicActivityResponse:
    activity = _get_activity_or_404(db, activity_id)

    if current_user.role == UserRole.FACULTY.value:
        own_id = ensure_faculty_profile_link(current_user)
        if activity.faculty_id != own_id:
            raise ForbiddenError("You can only edit your own achievements.")
    elif current_user.role != UserRole.ADMIN.value:
        raise ForbiddenError("You do not have permission to edit academic activities.")

    updates = payload.model_dump(exclude_unset=True)
    for non_null in ("activity_type", "title", "organization", "activity_date", "year"):
        if non_null in updates and updates[non_null] is None:
            raise BusinessValidationError(f"{non_null} cannot be null.")

    merged_start = updates.get("activity_date", activity.activity_date)
    merged_end = updates.get("end_date", activity.end_date) or merged_start
    merged_year = updates.get("year", activity.year)
    if merged_end < merged_start:
        raise BusinessValidationError("end_date cannot be earlier than activity_date.")
    if not (merged_start.year <= merged_year <= merged_end.year):
        raise BusinessValidationError("year must fall within the activity date range.")

    if "activity_type" in updates:
        updates["activity_type"] = updates["activity_type"].value

    for field, value in updates.items():
        setattr(activity, field, value)

    db.commit()
    try:
        from app.services import rag_service

        rag_service.sync_faculty_profile(db, activity.faculty_id)
    except Exception:
        pass
    return _serialize_activity(_get_activity_or_404(db, activity.id))


def delete_activity(db: Session, activity_id: int, current_user: User) -> None:
    activity = _get_activity_or_404(db, activity_id)
    if current_user.role == UserRole.FACULTY.value:
        own_id = ensure_faculty_profile_link(current_user)
        if activity.faculty_id != own_id:
            raise ForbiddenError("You can only delete your own achievements.")
    elif current_user.role != UserRole.ADMIN.value:
        raise ForbiddenError("You do not have permission to delete academic activities.")

    db.delete(activity)
    db.commit()
    try:
        from app.services import rag_service

        rag_service.remove_source_from_index(f"activity:{activity_id}")
    except Exception:
        pass
