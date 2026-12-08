from collections.abc import Callable
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import ApprovalStatus, User, UserRole

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Authenticate Bearer JWT and return the active User record."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Authentication required. Please sign in.")

    payload = decode_access_token(credentials.credentials)
    subject = payload.get("sub")
    token_version = payload.get("tv")
    if not subject:
        raise UnauthorizedError("Invalid authentication token.")

    try:
        user_id = int(subject)
    except (TypeError, ValueError) as exc:
        raise UnauthorizedError("Invalid authentication token.") from exc

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise UnauthorizedError("User account no longer exists.")
    if user.approval_status == ApprovalStatus.PENDING.value:
        raise ForbiddenError("Your registration is pending Administrator approval.")
    if user.approval_status == ApprovalStatus.REJECTED.value:
        raise ForbiddenError(
            "Your registration request was rejected. Contact an administrator."
        )
    if not user.is_active:
        raise ForbiddenError("Your account has been deactivated. Contact an administrator.")
    if token_version != user.token_version:
        raise UnauthorizedError("Session is no longer valid. Please sign in again.")

    return user


def require_roles(*allowed_roles: UserRole) -> Callable[[User], User]:
    """Return a FastAPI dependency that enforces membership in allowed_roles."""
    allowed_values = {role.value for role in allowed_roles}

    def _dependency(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_values:
            raise ForbiddenError("You do not have permission to access this resource.")
        return current_user

    return _dependency


require_admin = require_roles(UserRole.ADMIN)


def ensure_hod_department(user: User) -> str:
    """Return the HOD's assigned department or raise ForbiddenError if unassigned."""
    dept = (user.department or "").strip()
    if not dept:
        raise ForbiddenError(
            "Your HOD account is not assigned to a department. Contact an administrator."
        )
    return dept


def ensure_faculty_profile_link(user: User) -> int:
    """Return the Faculty user's linked faculty_id or raise ForbiddenError if unlinked."""
    if not user.faculty_id:
        raise ForbiddenError(
            "Your account is not yet linked to a faculty profile. Contact an administrator."
        )
    return user.faculty_id
