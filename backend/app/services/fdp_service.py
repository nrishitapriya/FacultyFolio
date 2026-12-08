from datetime import date
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.dependencies import ensure_faculty_profile_link, ensure_hod_department
from app.core.exceptions import (
    BusinessValidationError,
    ForbiddenError,
    NotFoundError,
)
from app.models.faculty import Faculty
from app.models.fdp_record import FDPRecord
from app.models.user import User, UserRole
from app.schemas.document import DocumentResponse
from app.schemas.fdp_record import FDPRecordCreate, FDPRecordResponse, FDPRecordUpdate
from app.services.faculty_service import ensure_faculty_read_access, get_faculty_or_404


def _get_fdp_or_404(db: Session, record_id: int) -> FDPRecord:
    """Fetch an FDP record by primary key or raise NotFoundError."""
    record = (
        db.query(FDPRecord)
        .options(joinedload(FDPRecord.faculty), joinedload(FDPRecord.documents))
        .filter(FDPRecord.id == record_id)
        .first()
    )
    if not record:
        raise NotFoundError(f"FDP record with id={record_id} was not found.")
    return record


def _serialize_fdp(record: FDPRecord) -> FDPRecordResponse:
    """Convert an FDPRecord ORM object into FDPRecordResponse."""
    faculty_name = record.faculty.faculty_name if record.faculty else None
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
        for doc in sorted(record.documents or [], key=lambda d: d.id, reverse=True)
    ]
    return FDPRecordResponse(
        id=record.id,
        faculty_id=record.faculty_id,
        faculty_name=faculty_name,
        program_name=record.program_name,
        category=record.category,
        duration_hours=record.duration_hours,
        start_date=record.start_date,
        end_date=record.end_date,
        year=record.year,
        organizer=record.organizer,
        description=record.description,
        approval_status=record.approval_status or "APPROVED",
        created_at=record.created_at,
        documents=docs,
    )


def create_fdp_record(
    db: Session, payload: FDPRecordCreate, current_user: User
) -> FDPRecordResponse:
    """Create an FDP record, deriving faculty_id from JWT for Faculty callers."""
    if current_user.role == UserRole.FACULTY.value:
        own_id = ensure_faculty_profile_link(current_user)
        if payload.faculty_id is not None and payload.faculty_id != own_id:
            raise ForbiddenError("You can only create FDP records for your own profile.")
        target_faculty_id = own_id
        approval_status = "APPROVED"
    elif current_user.role == UserRole.ADMIN.value:
        if payload.faculty_id is None:
            raise BusinessValidationError("faculty_id is required.")
        target_faculty_id = payload.faculty_id
        approval_status = "APPROVED"
    else:
        raise ForbiddenError("You do not have permission to create FDP records.")

    faculty = get_faculty_or_404(db, target_faculty_id)
    record_data = payload.model_dump(exclude={"faculty_id"})
    record = FDPRecord(
        faculty_id=faculty.id,
        approval_status=approval_status,
        **record_data,
    )
    db.add(record)
    db.commit()
    try:
        from app.services import rag_service

        rag_service.sync_faculty_profile(db, faculty.id)
    except Exception:
        pass
    return _serialize_fdp(_get_fdp_or_404(db, record.id))


def get_all_fdp_records(
    db: Session,
    current_user: User,
    category: str | None = None,
    year: int | None = None,
    faculty_id: int | None = None,
    approval_status: str | None = None,
    department: str | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
) -> list[FDPRecordResponse]:
    """Return FDP records scoped to the authenticated user's role and overlapping date/other filters."""
    if start_date is not None and end_date is not None and end_date < start_date:
        raise BusinessValidationError("end_date cannot be earlier than start_date.")

    query = (
        db.query(FDPRecord)
        .join(FDPRecord.faculty)
        .options(joinedload(FDPRecord.faculty), joinedload(FDPRecord.documents))
    )

    if current_user.role == UserRole.HOD.value:
        hod_dept = ensure_hod_department(current_user)
        if faculty_id is not None:
            target = get_faculty_or_404(db, faculty_id)
            ensure_faculty_read_access(target, current_user)
        query = query.filter(func.lower(Faculty.department) == hod_dept.lower())
    elif current_user.role == UserRole.FACULTY.value:
        own_faculty_id = ensure_faculty_profile_link(current_user)
        if faculty_id is not None and faculty_id != own_faculty_id:
            raise ForbiddenError("You can only access your own FDP records.")
        query = query.filter(FDPRecord.faculty_id == own_faculty_id)

    if category and category.strip():
        query = query.filter(
            func.lower(FDPRecord.category) == category.strip().lower()
        )
    if department and department.strip():
        query = query.filter(
            func.lower(Faculty.department) == department.strip().lower()
        )
    if year is not None:
        query = query.filter(FDPRecord.year == year)
    if start_date is not None:
        query = query.filter(FDPRecord.end_date >= start_date)
    if end_date is not None:
        query = query.filter(FDPRecord.start_date <= end_date)
    if faculty_id is not None:
        query = query.filter(FDPRecord.faculty_id == faculty_id)
    if approval_status and approval_status.strip():
        query = query.filter(
            func.upper(FDPRecord.approval_status) == approval_status.strip().upper()
        )

    rows = query.order_by(
        FDPRecord.year.desc(), FDPRecord.start_date.desc(), FDPRecord.id.desc()
    ).all()
    return [_serialize_fdp(row) for row in rows]


def get_fdp_record_by_id(
    db: Session, record_id: int, current_user: User
) -> FDPRecordResponse:
    """Return a single FDP record by ID after verifying RBAC permissions."""
    record = _get_fdp_or_404(db, record_id)
    if record.faculty is None:
        raise NotFoundError(f"Faculty member for FDP record id={record_id} not found.")
    ensure_faculty_read_access(record.faculty, current_user)
    return _serialize_fdp(record)


def get_fdp_records_by_faculty(
    db: Session, faculty_id: int, current_user: User
) -> list[FDPRecordResponse]:
    """Validate faculty existence & RBAC permission and return their FDP records."""
    faculty = get_faculty_or_404(db, faculty_id)
    ensure_faculty_read_access(faculty, current_user)
    return get_all_fdp_records(db, current_user=current_user, faculty_id=faculty_id)


def update_fdp_record(
    db: Session, record_id: int, payload: FDPRecordUpdate, current_user: User
) -> FDPRecordResponse:
    """Update an existing FDP record while enforcing ownership/Admin role and validation."""
    record = _get_fdp_or_404(db, record_id)
    updates = payload.model_dump(exclude_unset=True)

    non_nullable = {
        "faculty_id",
        "program_name",
        "category",
        "duration_hours",
        "start_date",
        "end_date",
        "year",
        "organizer",
    }
    if any(field in non_nullable and updates[field] is None for field in updates):
        raise BusinessValidationError("Required FDP fields cannot be null.")

    if current_user.role == UserRole.FACULTY.value:
        own_id = ensure_faculty_profile_link(current_user)
        if record.faculty_id != own_id:
            raise ForbiddenError("You can only edit your own FDP records.")
        if "faculty_id" in updates and updates["faculty_id"] != own_id:
            raise ForbiddenError("You cannot transfer an FDP record to another faculty member.")
        updates.pop("faculty_id", None)
    elif current_user.role == UserRole.ADMIN.value:
        if "faculty_id" in updates:
            get_faculty_or_404(db, updates["faculty_id"])
    else:
        raise ForbiddenError("You do not have permission to edit FDP records.")

    merged_start = updates.get("start_date", record.start_date)
    merged_end = updates.get("end_date", record.end_date)
    merged_year = updates.get("year", record.year)

    if merged_end < merged_start:
        raise BusinessValidationError("end_date cannot be earlier than start_date.")
    if not (merged_start.year <= merged_year <= merged_end.year):
        raise BusinessValidationError(
            "year must fall within the start_date and end_date year range."
        )

    for field, value in updates.items():
        setattr(record, field, value)

    if record.approval_status == "PENDING" and current_user.role in {
        UserRole.FACULTY.value,
        UserRole.ADMIN.value,
    }:
        record.approval_status = "APPROVED"

    db.commit()
    try:
        from app.services import rag_service

        rag_service.sync_faculty_profile(db, record.faculty_id)
    except Exception:
        pass
    return _serialize_fdp(_get_fdp_or_404(db, record.id))


def set_fdp_approval_status(
    db: Session, record_id: int, status_value: str
) -> FDPRecordResponse:
    """Approve or reject a Faculty-submitted FDP record (Admin only)."""
    record = _get_fdp_or_404(db, record_id)
    record.approval_status = status_value
    db.commit()
    try:
        from app.services import rag_service

        rag_service.sync_faculty_profile(db, record.faculty_id)
    except Exception:
        pass
    return _serialize_fdp(_get_fdp_or_404(db, record.id))


def delete_fdp_record(db: Session, record_id: int, current_user: User) -> None:
    """Delete an FDP record (Admin or owning Faculty)."""
    record = _get_fdp_or_404(db, record_id)
    if current_user.role == UserRole.FACULTY.value:
        own_id = ensure_faculty_profile_link(current_user)
        if record.faculty_id != own_id:
            raise ForbiddenError("You can only delete your own FDP records.")
    elif current_user.role != UserRole.ADMIN.value:
        raise ForbiddenError("You do not have permission to delete FDP records.")

    db.delete(record)
    db.commit()
    try:
        from app.services import rag_service

        rag_service.remove_source_from_index(f"fdp:{record_id}")
    except Exception:
        pass
