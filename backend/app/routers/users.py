from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin
from app.db.session import get_db
from app.models.user import ApprovalStatus, User, UserRole
from app.schemas.user import UserCreate, UserResponse, UserStatusUpdate, UserUpdate
from app.services import user_service

router = APIRouter(prefix="/api/users", tags=["User Management"])


@router.get(
    "",
    response_model=list[UserResponse],
    summary="List all user accounts (Admin only)",
)
def list_users(
    role: UserRole | None = Query(default=None, description="Filter by role."),
    department: str | None = Query(default=None, description="Filter by department."),
    is_active: bool | None = Query(default=None, description="Filter by active status."),
    approval_status: ApprovalStatus | None = Query(
        default=None, description="Filter by registration approval status."
    ),
    search: str | None = Query(default=None, description="Search by name, email, or Employee ID."),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[UserResponse]:
    """Retrieve all user accounts for administrative management."""
    return user_service.list_users(
        db,
        role=role,
        department=department,
        is_active=is_active,
        approval_status=approval_status,
        search=search,
    )


@router.post(
    "",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create HOD, Faculty, or Admin account (Admin only)",
)
def create_user(
    payload: UserCreate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Create a new authenticated account with role, department, and optional faculty link."""
    return user_service.create_user(db, payload)


@router.put(
    "/{user_id}",
    response_model=UserResponse,
    summary="Update a user account (Admin only)",
)
def update_user(
    user_id: int,
    payload: UserUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Update a user's profile, role, department, faculty link, password, or active status."""
    return user_service.update_user(db, user_id, payload, actor=admin)


@router.patch(
    "/{user_id}/status",
    response_model=UserResponse,
    summary="Activate or deactivate a user account (Admin only)",
)
def update_user_status(
    user_id: int,
    payload: UserStatusUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Toggle whether a user account is active."""
    return user_service.update_user_status(db, user_id, payload.is_active, actor=admin)


@router.post(
    "/{user_id}/approve",
    response_model=UserResponse,
    summary="Approve a pending user registration (Admin only)",
)
def approve_user(
    user_id: int,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Approve a pending Faculty registration and activate the account."""
    return user_service.approve_user(db, user_id)


@router.post(
    "/{user_id}/reject",
    response_model=UserResponse,
    summary="Reject a user registration request (Admin only)",
)
def reject_user(
    user_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Reject a pending Faculty registration and block login."""
    return user_service.reject_user(db, user_id, actor=admin)
