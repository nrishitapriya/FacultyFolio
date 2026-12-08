import logging
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.models.user import User, UserRole

logger = logging.getLogger(__name__)


def bootstrap_admin_from_env(db: Session) -> bool:
    """Create an initial ADMIN account from env vars only if no ADMIN exists yet."""
    settings = get_settings()
    email = (settings.initial_admin_email or "").strip().lower()
    password = settings.initial_admin_password or ""
    full_name = (settings.initial_admin_name or "System Administrator").strip()

    if not email or not password:
        return False

    existing_admin = (
        db.query(User).filter(User.role == UserRole.ADMIN.value).first()
    )
    if existing_admin is not None:
        return False

    existing_email = (
        db.query(User).filter(func.lower(User.email) == email).first()
    )
    if existing_email is not None:
        logger.warning(
            "INITIAL_ADMIN_EMAIL '%s' already belongs to an existing user; skipping bootstrap.",
            email,
        )
        return False

    if len(password) < 8:
        logger.warning("INITIAL_ADMIN_PASSWORD must be at least 8 characters; skipping bootstrap.")
        return False

    admin = User(
        full_name=full_name,
        email=email,
        password_hash=hash_password(password),
        role=UserRole.ADMIN.value,
        department=None,
        faculty_id=None,
        is_active=True,
    )
    db.add(admin)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return False
    logger.info("Bootstrapped initial ADMIN account for '%s'.", email)
    return True
