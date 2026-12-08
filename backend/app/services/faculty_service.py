from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.dependencies import ensure_faculty_profile_link, ensure_hod_department
from app.core.exceptions import (
    BusinessValidationError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
)
from app.models.academic_activity import ActivityType
from app.models.faculty import Faculty
from app.models.user import User, UserRole
from app.schemas.academic_activity import AcademicActivityResponse
from app.schemas.document import DocumentResponse
from app.schemas.faculty import (
    FacultyCreate,
    FacultyDetailResponse,
    FacultyResponse,
    FacultySelfUpdate,
    FacultyUpdate,
)
from app.schemas.fdp_record import FDPRecordResponse


def get_faculty_or_404(db: Session, faculty_id: int) -> Faculty:
    """Fetch a faculty row by primary key or raise NotFoundError."""
    faculty = db.query(Faculty).filter(Faculty.id == faculty_id).first()
    if not faculty:
        raise NotFoundError(f"Faculty member with id={faculty_id} was not found.")
    return faculty


def ensure_faculty_read_access(faculty: Faculty, current_user: User) -> None:
    """Enforce role-based read access for a specific Faculty record."""
    if current_user.role == UserRole.ADMIN.value:
        return
    if current_user.role == UserRole.HOD.value:
        hod_dept = ensure_hod_department(current_user)
        if faculty.department.strip().lower() != hod_dept.lower():
            raise ForbiddenError(
                "You can only access faculty members within your assigned department."
            )
        return
    if current_user.role == UserRole.FACULTY.value:
        own_faculty_id = ensure_faculty_profile_link(current_user)
        if faculty.id != own_faculty_id:
            raise ForbiddenError("You can only access your own faculty profile.")
        return
    raise ForbiddenError("Unsupported user role.")


def _ensure_unique_employee_id(
    db: Session, employee_id: str, exclude_faculty_id: int | None = None
) -> None:
    """Reject duplicate employee_id values (case-insensitive)."""
    query = db.query(Faculty).filter(
        func.lower(Faculty.employee_id) == employee_id.lower()
    )
    if exclude_faculty_id is not None:
        query = query.filter(Faculty.id != exclude_faculty_id)
    if query.first() is not None:
        raise ConflictError(
            f"A faculty member with employee_id '{employee_id}' already exists."
        )


def _serialize_doc(doc, faculty_name: str) -> DocumentResponse:
    return DocumentResponse(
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


def create_faculty(db: Session, payload: FacultyCreate) -> FacultyResponse:
    """Create and persist a new faculty record."""
    _ensure_unique_employee_id(db, payload.employee_id)
    faculty = Faculty(**payload.model_dump())
    db.add(faculty)
    db.commit()
    db.refresh(faculty)
    try:
        from app.services import rag_service

        rag_service.sync_faculty_profile(db, faculty.id)
    except Exception:
        pass
    return FacultyResponse.model_validate(faculty)


def get_all_faculty(
    db: Session,
    current_user: User,
    department: str | None = None,
    search: str | None = None,
) -> list[FacultyResponse]:
    """Return faculty records scoped to the authenticated user's role."""
    query = db.query(Faculty).options(joinedload(Faculty.user_account))

    if current_user.role == UserRole.HOD.value:
        hod_dept = ensure_hod_department(current_user)
        if department and department.strip() and department.strip().lower() != hod_dept.lower():
            raise ForbiddenError("You cannot access faculty from other departments.")
        query = query.filter(func.lower(Faculty.department) == hod_dept.lower())
    elif current_user.role == UserRole.FACULTY.value:
        own_faculty_id = ensure_faculty_profile_link(current_user)
        query = query.filter(Faculty.id == own_faculty_id)
    elif department and department.strip():
        query = query.filter(
            func.lower(Faculty.department) == department.strip().lower()
        )

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            Faculty.faculty_name.ilike(term)
            | Faculty.employee_id.ilike(term)
            | Faculty.email.ilike(term)
        )
    rows = query.order_by(Faculty.faculty_name.asc(), Faculty.id.asc()).all()
    results: list[FacultyResponse] = []
    for row in rows:
        item = FacultyResponse.model_validate(row)
        if row.user_account is not None:
            item.registration_method = row.user_account.registration_method
            item.registered_at = row.user_account.created_at
        else:
            item.registration_method = "ADMIN_ADDED"
        results.append(item)
    return results


def get_faculty_detail(
    db: Session, faculty_id: int, current_user: User
) -> FacultyDetailResponse:
    """Return an individual faculty profile along with consolidated FDPs, activities, and documents."""
    faculty = (
        db.query(Faculty)
        .options(
            joinedload(Faculty.fdp_records),
            joinedload(Faculty.academic_activities),
            joinedload(Faculty.documents),
        )
        .filter(Faculty.id == faculty_id)
        .first()
    )
    if not faculty:
        raise NotFoundError(f"Faculty member with id={faculty_id} was not found.")

    ensure_faculty_read_access(faculty, current_user)

    docs_by_fdp: dict[int, list[DocumentResponse]] = {}
    docs_by_activity: dict[int, list[DocumentResponse]] = {}
    all_docs: list[DocumentResponse] = []

    sorted_docs = sorted(
        faculty.documents,
        key=lambda d: (d.uploaded_at, d.id),
        reverse=True,
    )
    for doc in sorted_docs:
        serialized = _serialize_doc(doc, faculty.faculty_name)
        all_docs.append(serialized)
        if doc.fdp_record_id is not None:
            docs_by_fdp.setdefault(doc.fdp_record_id, []).append(serialized)
        if doc.activity_id is not None:
            docs_by_activity.setdefault(doc.activity_id, []).append(serialized)

    sorted_records = sorted(
        faculty.fdp_records,
        key=lambda rec: (rec.year, rec.start_date, rec.id),
        reverse=True,
    )
    serialized_records = [
        FDPRecordResponse(
            id=rec.id,
            faculty_id=rec.faculty_id,
            faculty_name=faculty.faculty_name,
            program_name=rec.program_name,
            category=rec.category,
            duration_hours=rec.duration_hours,
            start_date=rec.start_date,
            end_date=rec.end_date,
            year=rec.year,
            organizer=rec.organizer,
            description=rec.description,
            approval_status=rec.approval_status or "APPROVED",
            created_at=rec.created_at,
            documents=docs_by_fdp.get(rec.id, []),
        )
        for rec in sorted_records
    ]

    sorted_activities = sorted(
        faculty.academic_activities,
        key=lambda act: (act.year, act.activity_date, act.id),
        reverse=True,
    )
    serialized_activities = [
        AcademicActivityResponse(
            id=act.id,
            faculty_id=act.faculty_id,
            faculty_name=faculty.faculty_name,
            activity_type=ActivityType(act.activity_type),
            title=act.title,
            organization=act.organization,
            role_in_activity=act.role_in_activity,
            level=act.level,
            activity_date=act.activity_date,
            end_date=act.end_date,
            year=act.year,
            duration_hours=act.duration_hours,
            credential_or_doi=act.credential_or_doi,
            description=act.description,
            created_at=act.created_at,
            documents=docs_by_activity.get(act.id, []),
        )
        for act in sorted_activities
    ]

    total_hours = round(sum(rec.duration_hours for rec in sorted_records), 2)
    approved_count = sum(
        1 for rec in serialized_records if rec.approval_status == "APPROVED"
    )
    pending_count = sum(
        1 for rec in serialized_records if rec.approval_status == "PENDING"
    )
    rejected_count = sum(
        1 for rec in serialized_records if rec.approval_status == "REJECTED"
    )

    return FacultyDetailResponse(
        id=faculty.id,
        faculty_name=faculty.faculty_name,
        employee_id=faculty.employee_id,
        department=faculty.department,
        designation=faculty.designation,
        email=faculty.email,
        phone=faculty.phone,
        qualification=faculty.qualification,
        specialization=faculty.specialization,
        experience_years=faculty.experience_years,
        bio=faculty.bio,
        total_fdp_count=len(serialized_records),
        total_fdp_hours=total_hours,
        approved_fdp_count=approved_count,
        pending_fdp_count=pending_count,
        rejected_fdp_count=rejected_count,
        total_activities=len(serialized_activities),
        total_documents=len(all_docs),
        fdp_records=serialized_records,
        academic_activities=serialized_activities,
        documents=all_docs,
    )


def get_my_faculty_profile(db: Session, current_user: User) -> FacultyDetailResponse:
    """Return the authenticated Faculty user's own consolidated profile."""
    own_id = ensure_faculty_profile_link(current_user)
    return get_faculty_detail(db, own_id, current_user)


def update_my_faculty_profile(
    db: Session, payload: FacultySelfUpdate, current_user: User
) -> FacultyResponse:
    """Allow Faculty to edit permitted personal/professional fields on their own profile."""
    own_id = ensure_faculty_profile_link(current_user)
    faculty = get_faculty_or_404(db, own_id)
    updates = payload.model_dump(exclude_unset=True)

    for non_null in ("faculty_name", "designation", "email"):
        if non_null in updates and updates[non_null] is None:
            raise BusinessValidationError(f"{non_null} cannot be null.")

    for field, value in updates.items():
        setattr(faculty, field, value)

    if "faculty_name" in updates and updates["faculty_name"]:
        current_user.full_name = updates["faculty_name"]

    db.commit()
    db.refresh(faculty)
    return FacultyResponse.model_validate(faculty)


def update_faculty(
    db: Session, faculty_id: int, payload: FacultyUpdate
) -> FacultyResponse:
    """Update fields on an existing faculty member (Admin)."""
    faculty = get_faculty_or_404(db, faculty_id)
    updates = payload.model_dump(exclude_unset=True)
    non_nullable = {"faculty_name", "employee_id", "department", "designation", "email"}
    if any(field in non_nullable and updates[field] is None for field in updates):
        raise BusinessValidationError("Required faculty fields cannot be null.")

    if "employee_id" in updates:
        _ensure_unique_employee_id(
            db, updates["employee_id"], exclude_faculty_id=faculty_id
        )

    for field, value in updates.items():
        setattr(faculty, field, value)

    db.commit()
    db.refresh(faculty)
    try:
        from app.services import rag_service

        rag_service.sync_faculty_profile(db, faculty.id)
    except Exception:
        pass
    return FacultyResponse.model_validate(faculty)


def delete_faculty(db: Session, faculty_id: int) -> None:
    """Delete a faculty member and cascade-delete associated records."""
    faculty = get_faculty_or_404(db, faculty_id)
    db.delete(faculty)
    db.commit()
    try:
        from app.services import rag_service

        rag_service.reindex_all(db)
    except Exception:
        pass
