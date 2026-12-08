from collections import defaultdict
from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from threading import Lock
import time
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import (
    BusinessValidationError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    TooManyRequestsError,
    UnauthorizedError,
)
from app.core.security import create_access_token, hash_password, verify_password
from app.models.faculty import Faculty
from app.models.password_reset import PasswordResetToken
from app.models.user import ApprovalStatus, User, UserRole
from app.schemas.auth import (
    AuthenticatedUserResponse,
    ChangePasswordRequest,
    CollegePasswordRegisterRequest,
    FacultyRegisterRequest,
    FacultyRegisterResponse,
    ForgotPasswordResponse,
    LoginResponse,
    ResetPasswordRequest,
)
from app.services import email_service, settings_service

_COLLEGE_REG_WINDOW_SECONDS = 300
_COLLEGE_REG_MAX_FAILURES = 5
_COLLEGE_REG_ATTEMPTS: dict[str, list[float]] = defaultdict(list)
_COLLEGE_REG_LOCK = Lock()


def reset_college_reg_rate_limiter() -> None:
    """Clear tracked college-password failed attempts (used by test isolation)."""
    with _COLLEGE_REG_LOCK:
        _COLLEGE_REG_ATTEMPTS.clear()


def _prune_attempts(key: str, now_ts: float) -> list[float]:
    cutoff = now_ts - _COLLEGE_REG_WINDOW_SECONDS
    recent = [ts for ts in _COLLEGE_REG_ATTEMPTS[key] if ts > cutoff]
    if recent:
        _COLLEGE_REG_ATTEMPTS[key] = recent
    else:
        _COLLEGE_REG_ATTEMPTS.pop(key, None)
    return recent


def _enforce_college_reg_rate_limit(client_key: str) -> None:
    now_ts = time.monotonic()
    with _COLLEGE_REG_LOCK:
        recent = _prune_attempts(client_key, now_ts)
        if len(recent) >= _COLLEGE_REG_MAX_FAILURES:
            raise TooManyRequestsError(
                "Too many failed College Registration Password attempts. Please try again later."
            )


def _record_college_reg_failure(client_key: str) -> None:
    now_ts = time.monotonic()
    with _COLLEGE_REG_LOCK:
        _prune_attempts(client_key, now_ts)
        _COLLEGE_REG_ATTEMPTS[client_key].append(now_ts)


def _role_mismatch_message(actual_role: str, expected_role: UserRole) -> str:
    if expected_role == UserRole.ADMIN and actual_role == UserRole.FACULTY.value:
        return "This account is not registered as Admin. Please select Faculty."
    if expected_role == UserRole.FACULTY and actual_role == UserRole.ADMIN.value:
        return "This account is not registered as Faculty. Please select Admin."
    return f"This account is not registered as {expected_role.value}."


def _hash_reset_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def authenticate_user(
    db: Session,
    email: str,
    password: str,
    expected_role: UserRole | None = None,
) -> LoginResponse:
    """Validate credentials, approval status, and role, then issue a signed JWT."""
    normalized_email = email.strip().lower()
    user = db.query(User).filter(func.lower(User.email) == normalized_email).first()
    if not user or not verify_password(password, user.password_hash):
        raise UnauthorizedError("Invalid email or password.")

    if user.approval_status == ApprovalStatus.PENDING.value:
        raise ForbiddenError(
            "Your registration is pending Administrator approval."
        )
    if user.approval_status == ApprovalStatus.REJECTED.value:
        raise ForbiddenError(
            "Your registration request was rejected. Contact an administrator."
        )
    if not user.is_active:
        raise ForbiddenError(
            "Your account has been deactivated. Contact an administrator."
        )

    if expected_role is not None and user.role != expected_role.value:
        raise ForbiddenError(_role_mismatch_message(user.role, expected_role))

    token, expires_in = create_access_token(
        user_id=user.id,
        email=user.email,
        role=user.role,
        department=user.department,
        faculty_id=user.faculty_id,
        token_version=user.token_version,
    )

    return LoginResponse(
        access_token=token,
        expires_in=expires_in,
        user=AuthenticatedUserResponse.model_validate(user),
    )


def register_faculty(
    db: Session, payload: FacultyRegisterRequest
) -> FacultyRegisterResponse:
    """Register a new PENDING Faculty account linked to a Faculty Profile."""
    existing_email = (
        db.query(User).filter(func.lower(User.email) == payload.email.lower()).first()
    )
    if existing_email is not None:
        raise ConflictError("This email address is already registered.")

    faculty = (
        db.query(Faculty)
        .filter(func.lower(Faculty.employee_id) == payload.employee_id.lower())
        .first()
    )

    if faculty is None:
        if not payload.department or not payload.designation:
            raise NotFoundError(
                f"No faculty profile found with employee ID '{payload.employee_id}'. "
                "Provide department and designation or contact your Administrator."
            )
        faculty = Faculty(
            faculty_name=payload.full_name or payload.employee_id,
            employee_id=payload.employee_id,
            department=payload.department,
            designation=payload.designation,
            email=payload.email,
        )
        db.add(faculty)
        db.flush()
    else:
        existing_profile_account = (
            db.query(User).filter(User.faculty_id == faculty.id).first()
        )
        if existing_profile_account is not None:
            raise ConflictError(
                "An account is already registered for this Faculty Profile."
            )

    user = User(
        full_name=payload.full_name or faculty.faculty_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=UserRole.FACULTY.value,
        department=faculty.department,
        faculty_id=faculty.id,
        approval_status=ApprovalStatus.PENDING.value,
        registration_method="ADMIN_APPROVAL",
        is_active=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    return FacultyRegisterResponse(
        message="Registration successful. Your account is awaiting Administrator approval.",
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        employee_id=faculty.employee_id,
        department=faculty.department,
        approval_status=ApprovalStatus(user.approval_status),
        registration_method=user.registration_method,
    )


def _generate_unique_employee_id(db: Session) -> str:
    """Generate a deterministic collision-free Employee ID for self-registered faculty."""
    seq = db.query(Faculty).count() + 101
    while True:
        candidate = f"FAC{seq}"
        exists = (
            db.query(Faculty)
            .filter(func.lower(Faculty.employee_id) == candidate.lower())
            .first()
        )
        if exists is None:
            return candidate
        seq += 1


def register_faculty_with_college_password(
    db: Session,
    payload: CollegePasswordRegisterRequest,
    client_ip: str = "unknown",
) -> FacultyRegisterResponse:
    """Register & auto-activate a new Faculty profile + account using the College Passkey."""
    rate_key = f"{client_ip or 'unknown'}"
    _enforce_college_reg_rate_limit(rate_key)

    inst = settings_service.get_or_create_institution_settings(db)
    env_passkey = (get_settings().college_passkey or "").strip()
    is_expired = settings_service.is_college_reg_expired(inst.college_reg_expires_at)
    explicitly_disabled = (
        inst.college_reg_password_updated_at is not None and not inst.college_reg_enabled
    )
    has_active_db_hash = bool(inst.college_reg_enabled and inst.college_reg_password_hash)

    if explicitly_disabled or is_expired or (not has_active_db_hash and not env_passkey):
        raise ForbiddenError(
            "College password registration is currently disabled. Please contact the Administrator."
        )

    supplied_passkey = (
        payload.college_passkey or payload.college_registration_password or ""
    )
    matches_db = bool(
        has_active_db_hash
        and verify_password(supplied_passkey, inst.college_reg_password_hash)
    )
    matches_env = bool(
        env_passkey and secrets.compare_digest(supplied_passkey, env_passkey)
    )
    if not (matches_db or matches_env):
        _record_college_reg_failure(rate_key)
        raise UnauthorizedError("Invalid College Passkey. Please verify and try again.")

    existing_email = (
        db.query(User).filter(func.lower(User.email) == payload.email.lower()).first()
    )
    if existing_email is not None:
        raise ConflictError("This email address is already registered.")

    faculty: Faculty | None = None
    if payload.employee_id:
        faculty = (
            db.query(Faculty)
            .filter(func.lower(Faculty.employee_id) == payload.employee_id.lower())
            .first()
        )
        if faculty is None:
            raise NotFoundError("Employee ID not found. Please verify your details.")
        if faculty.department.strip().lower() != payload.department.strip().lower():
            raise BusinessValidationError(
                "Department does not match the faculty profile for this Employee ID."
            )
        existing_profile_account = (
            db.query(User).filter(User.faculty_id == faculty.id).first()
        )
        if existing_profile_account is not None:
            raise ConflictError("An account is already registered for this Employee ID.")
    else:
        # Link to an existing unlinked Faculty row with same email (prevents duplicates), else create one
        existing_fac_by_email = (
            db.query(Faculty)
            .filter(func.lower(Faculty.email) == payload.email.lower())
            .first()
        )
        if existing_fac_by_email is not None:
            linked_user = (
                db.query(User).filter(User.faculty_id == existing_fac_by_email.id).first()
            )
            if linked_user is not None:
                raise ConflictError("An account is already registered for this email address.")
            faculty = existing_fac_by_email
            faculty.faculty_name = payload.full_name.strip()
            faculty.department = payload.department.strip()
            if payload.designation:
                faculty.designation = payload.designation.strip()
        else:
            faculty = Faculty(
                faculty_name=payload.full_name.strip(),
                employee_id=_generate_unique_employee_id(db),
                department=payload.department.strip(),
                designation=(payload.designation or "Faculty Member").strip(),
                email=payload.email,
            )
            db.add(faculty)
            db.flush()

    user = User(
        full_name=payload.full_name.strip(),
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=UserRole.FACULTY.value,
        department=faculty.department,
        faculty_id=faculty.id,
        approval_status=ApprovalStatus.APPROVED.value,
        registration_method="COLLEGE_PASSWORD",
        is_active=True,
    )
    db.add(user)
    inst.college_reg_count = int(inst.college_reg_count or 0) + 1
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError(
            "An account with this email or Employee ID is already registered."
        ) from exc
    db.refresh(user)
    try:
        from app.services import rag_service

        rag_service.sync_faculty_profile(db, faculty.id)
    except Exception:
        pass

    return FacultyRegisterResponse(
        message="Registration Successful! Please Login.",
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        employee_id=faculty.employee_id,
        department=faculty.department,
        approval_status=ApprovalStatus(user.approval_status),
        registration_method=user.registration_method,
    )


def request_password_reset(db: Session, email: str) -> ForgotPasswordResponse:
    """Create a single-use hashed reset token and send email if SMTP is configured."""
    settings = get_settings()
    missing_keys = email_service.get_missing_smtp_keys()
    smtp_ready = settings.is_smtp_configured

    normalized_email = email.strip().lower()
    user = db.query(User).filter(func.lower(User.email) == normalized_email).first()

    if (
        smtp_ready
        and user is not None
        and user.is_active
        and user.approval_status == ApprovalStatus.APPROVED.value
    ):
        db.query(PasswordResetToken).filter(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        ).delete(synchronize_session=False)

        raw_token = secrets.token_urlsafe(32)
        expire_minutes = max(15, min(30, settings.password_reset_expire_minutes))
        expires_at = datetime.now(timezone.utc) + timedelta(minutes=expire_minutes)

        token_record = PasswordResetToken(
            user_id=user.id,
            token_hash=_hash_reset_token(raw_token),
            expires_at=expires_at,
        )
        db.add(token_record)
        db.commit()

        base_url = settings.frontend_base_url.rstrip("/")
        reset_url = f"{base_url}/reset-password?token={raw_token}"
        email_service.send_password_reset_email(
            recipient_email=user.email,
            full_name=user.full_name,
            reset_url=reset_url,
            expire_minutes=expire_minutes,
        )

    if not smtp_ready:
        return ForgotPasswordResponse(
            message=(
                "Email delivery is not configured on the server. Set the required SMTP "
                "environment variables in backend/.env to enable password reset emails."
            ),
            email_service_configured=False,
            missing_config_keys=missing_keys,
        )

    return ForgotPasswordResponse(
        message=(
            "If an active account exists for that email address, a password reset link "
            "has been sent."
        ),
        email_service_configured=True,
        missing_config_keys=[],
    )


def reset_password_with_token(db: Session, payload: ResetPasswordRequest) -> None:
    """Verify single-use reset token, update hashed password, and revoke active sessions."""
    token_hash = _hash_reset_token(payload.token.strip())
    record = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == token_hash)
        .first()
    )
    if not record or record.used_at is not None:
        raise BusinessValidationError("Password reset link is invalid or has already been used.")

    now = datetime.now(timezone.utc)
    expires_at = record.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < now:
        raise BusinessValidationError("Password reset link has expired. Request a new one.")

    user = db.query(User).filter(User.id == record.user_id).first()
    if not user or not user.is_active:
        raise BusinessValidationError("Account is unavailable for password reset.")

    user.password_hash = hash_password(payload.new_password)
    user.token_version += 1
    record.used_at = now
    db.commit()


def change_own_password(
    db: Session, current_user: User, payload: ChangePasswordRequest
) -> None:
    """Verify current password, reject reuse, hash new password, and update user account."""
    if not verify_password(payload.current_password, current_user.password_hash):
        raise UnauthorizedError("Current password is incorrect.")
    if verify_password(payload.new_password, current_user.password_hash):
        raise BusinessValidationError(
            "New password must be different from your current password."
        )

    current_user.password_hash = hash_password(payload.new_password)
    db.commit()


def logout_user(db: Session, current_user: User) -> None:
    """Revoke active tokens for the user by incrementing token_version."""
    current_user.token_version += 1
    db.commit()
