from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import (
    BusinessValidationError,
    ConflictError,
    NotFoundError,
)
from app.core.security import hash_password
from app.models.faculty import Faculty
from app.models.user import ApprovalStatus, User, UserRole
from app.schemas.user import UserCreate, UserResponse, UserUpdate


def _serialize_user(user: User) -> UserResponse:
    """Convert a User ORM instance to UserResponse without exposing password_hash."""
    return UserResponse(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=UserRole(user.role),
        department=user.department,
        faculty_id=user.faculty_id,
        faculty_name=user.faculty.faculty_name if user.faculty else None,
        employee_id=user.faculty.employee_id if user.faculty else None,
        designation=user.faculty.designation if user.faculty else None,
        approval_status=ApprovalStatus(user.approval_status),
        is_active=user.is_active,
        created_at=user.created_at,
    )


def _get_user_or_404(db: Session, user_id: int) -> User:
    user = (
        db.query(User)
        .options(joinedload(User.faculty))
        .filter(User.id == user_id)
        .first()
    )
    if not user:
        raise NotFoundError(f"User account with id={user_id} was not found.")
    return user


def _ensure_unique_email(
    db: Session, email: str, exclude_user_id: int | None = None
) -> None:
    query = db.query(User).filter(func.lower(User.email) == email.lower())
    if exclude_user_id is not None:
        query = query.filter(User.id != exclude_user_id)
    if query.first() is not None:
        raise ConflictError(f"An account with email '{email}' already exists.")


def _validate_faculty_link(
    db: Session,
    faculty_id: int | None,
    department: str | None,
    role: UserRole,
    exclude_user_id: int | None = None,
) -> str | None:
    """Validate optional faculty_id link and enforce department consistency."""
    if faculty_id is None:
        if role == UserRole.HOD and not department:
            raise BusinessValidationError("department is required for HOD accounts.")
        return department

    faculty = db.query(Faculty).filter(Faculty.id == faculty_id).first()
    if not faculty:
        raise NotFoundError(f"Faculty member with id={faculty_id} was not found.")

    existing_link = db.query(User).filter(User.faculty_id == faculty_id)
    if exclude_user_id is not None:
        existing_link = existing_link.filter(User.id != exclude_user_id)
    if existing_link.first() is not None:
        raise ConflictError(
            f"Faculty member id={faculty_id} is already linked to another user account."
        )

    if not department:
        return faculty.department
    if department.strip().lower() != faculty.department.strip().lower():
        raise BusinessValidationError(
            f"User department '{department}' must match linked faculty department '{faculty.department}'."
        )
    return faculty.department


def create_user(db: Session, payload: UserCreate) -> UserResponse:
    """Create a new Admin, HOD, or Faculty account."""
    _ensure_unique_email(db, payload.email)
    resolved_department = _validate_faculty_link(
        db=db,
        faculty_id=payload.faculty_id,
        department=payload.department,
        role=payload.role,
    )

    user = User(
        full_name=payload.full_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=payload.role.value,
        department=resolved_department,
        faculty_id=payload.faculty_id,
        approval_status=ApprovalStatus.APPROVED.value,
        is_active=payload.is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return _serialize_user(_get_user_or_404(db, user.id))


def list_users(
    db: Session,
    role: UserRole | None = None,
    department: str | None = None,
    is_active: bool | None = None,
    approval_status: ApprovalStatus | None = None,
    search: str | None = None,
) -> list[UserResponse]:
    """List user accounts with optional role, department, active status, approval, and search filters."""
    query = db.query(User).outerjoin(User.faculty).options(joinedload(User.faculty))
    if role is not None:
        query = query.filter(User.role == role.value)
    if department and department.strip():
        query = query.filter(func.lower(User.department) == department.strip().lower())
    if is_active is not None:
        query = query.filter(User.is_active == is_active)
    if approval_status is not None:
        query = query.filter(User.approval_status == approval_status.value)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            User.full_name.ilike(term)
            | User.email.ilike(term)
            | Faculty.employee_id.ilike(term)
            | User.department.ilike(term)
        )

    rows = query.order_by(User.created_at.desc(), User.id.desc()).all()
    return [_serialize_user(row) for row in rows]


def update_user(
    db: Session, user_id: int, payload: UserUpdate, actor: User
) -> UserResponse:
    """Update an existing user account while enforcing safety & role constraints."""
    user = _get_user_or_404(db, user_id)
    updates = payload.model_dump(exclude_unset=True)

    non_nullable = {"full_name", "email", "password", "role", "is_active"}
    if any(field in non_nullable and updates[field] is None for field in updates):
        raise BusinessValidationError("Required user fields cannot be set to null.")

    if actor.id == user_id:
        if updates.get("is_active") is False:
            raise BusinessValidationError("You cannot deactivate your own Admin account.")
        if "role" in updates and updates["role"] != UserRole.ADMIN:
            raise BusinessValidationError("You cannot change your own Admin role.")

    if "email" in updates:
        _ensure_unique_email(db, updates["email"], exclude_user_id=user_id)

    target_role = updates.get("role", UserRole(user.role))
    target_faculty_id = updates.get("faculty_id", user.faculty_id)
    target_department = updates.get("department", user.department)

    if target_role == UserRole.ADMIN and "department" not in updates:
        target_department = updates.get("department", user.department)

    resolved_department = _validate_faculty_link(
        db=db,
        faculty_id=target_faculty_id,
        department=target_department,
        role=target_role,
        exclude_user_id=user_id,
    )

    if target_role == UserRole.FACULTY and not resolved_department and not target_faculty_id:
        raise BusinessValidationError(
            "FACULTY accounts require a linked faculty_id or a department."
        )

    if "password" in updates:
        user.password_hash = hash_password(updates.pop("password"))
        user.token_version += 1

    if "role" in updates:
        user.role = updates.pop("role").value

    if "is_active" in updates and updates["is_active"] is False and user.is_active:
        user.token_version += 1

    for field, value in updates.items():
        setattr(user, field, value)

    user.department = resolved_department
    db.commit()
    return _serialize_user(_get_user_or_404(db, user.id))


def update_user_status(
    db: Session, user_id: int, is_active: bool, actor: User
) -> UserResponse:
    """Activate or deactivate a user account."""
    if actor.id == user_id and not is_active:
        raise BusinessValidationError("You cannot deactivate your own Admin account.")

    user = _get_user_or_404(db, user_id)
    if user.is_active != is_active:
        user.is_active = is_active
        if not is_active:
            user.token_version += 1
        db.commit()
    return _serialize_user(_get_user_or_404(db, user.id))


def approve_user(db: Session, user_id: int) -> UserResponse:
    """Approve a pending or rejected user registration and activate login."""
    user = _get_user_or_404(db, user_id)
    user.approval_status = ApprovalStatus.APPROVED.value
    user.is_active = True
    db.commit()
    return _serialize_user(_get_user_or_404(db, user.id))


def reject_user(db: Session, user_id: int, actor: User) -> UserResponse:
    """Reject a user registration request and keep account inactive."""
    if actor.id == user_id:
        raise BusinessValidationError("You cannot reject your own Admin account.")

    user = _get_user_or_404(db, user_id)
    user.approval_status = ApprovalStatus.REJECTED.value
    user.is_active = False
    user.token_version += 1
    db.commit()
    return _serialize_user(_get_user_or_404(db, user.id))
