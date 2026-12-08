from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthenticatedUserResponse,
    ChangePasswordRequest,
    CollegePasswordRegisterRequest,
    FacultyRegisterRequest,
    FacultyRegisterResponse,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    LoginResponse,
    ResetPasswordRequest,
)
from app.schemas.settings import CollegeRegistrationPublicStatusResponse
from app.services import auth_service, settings_service

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.get(
    "/college-registration-status",
    response_model=CollegeRegistrationPublicStatusResponse,
    summary="Check whether College-Based Registration Password self-activation is enabled",
)
def get_college_registration_status(
    db: Session = Depends(get_db),
) -> CollegeRegistrationPublicStatusResponse:
    """Return non-sensitive public availability flags (never exposes password/hash)."""
    return settings_service.get_public_college_registration_status(db)


@router.post(
    "/register-faculty",
    response_model=FacultyRegisterResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new Faculty account (pending Admin approval)",
)
def register_faculty(
    payload: FacultyRegisterRequest,
    db: Session = Depends(get_db),
) -> FacultyRegisterResponse:
    """Self-register a Faculty account linked to a Faculty Profile."""
    return auth_service.register_faculty(db, payload)


@router.post(
    "/register-faculty/college-password",
    response_model=FacultyRegisterResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register and auto-activate Faculty account with the College Registration Password",
)
def register_faculty_with_college_password(
    payload: CollegePasswordRegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> FacultyRegisterResponse:
    """Validate College Password + Faculty Employee ID + Department and activate immediately."""
    forwarded_for = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    real_ip = request.headers.get("x-real-ip", "").strip()
    client_ip = real_ip or forwarded_for or (request.client.host if request.client else "unknown")
    return auth_service.register_faculty_with_college_password(db, payload, client_ip=client_ip)


@router.post(
    "/login",
    response_model=LoginResponse,
    status_code=status.HTTP_200_OK,
    summary="Sign in with email and password",
)
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
) -> LoginResponse:
    """Authenticate user credentials and issue a signed JWT access token."""
    return auth_service.authenticate_user(
        db,
        payload.email,
        payload.password,
        expected_role=payload.expected_role,
    )


@router.post(
    "/forgot-password",
    response_model=ForgotPasswordResponse,
    status_code=status.HTTP_200_OK,
    summary="Request a password reset email",
)
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
) -> ForgotPasswordResponse:
    """Generate a single-use hashed reset token and send an email when SMTP is configured."""
    return auth_service.request_password_reset(db, payload.email)


@router.post(
    "/reset-password",
    status_code=status.HTTP_200_OK,
    summary="Reset password using a single-use token",
)
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Validate reset token, update hashed password, and revoke prior sessions."""
    auth_service.reset_password_with_token(db, payload)
    return {"message": "Password updated successfully. You can now sign in."}


@router.post(
    "/change-password",
    status_code=status.HTTP_200_OK,
    summary="Change password for the currently authenticated user",
)
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Verify current password and update the authenticated account's hashed password."""
    auth_service.change_own_password(db, current_user, payload)
    return {"message": "Password updated successfully."}


@router.get(
    "/me",
    response_model=AuthenticatedUserResponse,
    summary="Get current authenticated user profile",
)
def get_me(
    current_user: User = Depends(get_current_user),
) -> AuthenticatedUserResponse:
    """Return the authenticated user's profile, role, department, and faculty link."""
    return AuthenticatedUserResponse.model_validate(current_user)


@router.post(
    "/logout",
    status_code=status.HTTP_200_OK,
    summary="Sign out and revoke active access tokens",
)
def logout(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Invalidate the current user's active JWT tokens server-side."""
    auth_service.logout_user(db, current_user)
    return {"message": "Signed out successfully."}
