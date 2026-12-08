from calendar import monthrange
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
import uuid
from fastapi import UploadFile
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import BusinessValidationError, NotFoundError
from app.core.security import hash_password
from app.models.institution_settings import InstitutionSettings
from app.models.user import User
from app.schemas.settings import (
    CollegeRegistrationPasswordUpdateRequest,
    CollegeRegistrationPublicStatusResponse,
    CollegeRegistrationSettingsResponse,
    CollegeRegistrationStatusUpdateRequest,
    InstitutionSettingsResponse,
    InstitutionSettingsUpdate,
    PublicInstitutionInfoResponse,
)


def _branding_dir() -> Path:
    root = Path(get_settings().upload_dir).resolve()
    target = (root / "branding").resolve()
    target.mkdir(parents=True, exist_ok=True)
    return target


def get_current_academic_start_year(
    start_month: int, start_day: int, ref_date: date | None = None
) -> int:
    today = ref_date or date.today()
    boundary = date(today.year, start_month, min(start_day, monthrange(today.year, start_month)[1]))
    return today.year if today >= boundary else today.year - 1


def compute_academic_year_bounds(
    start_year: int, start_month: int, start_day: int
) -> tuple[date, date, str]:
    safe_start_day = min(start_day, monthrange(start_year, start_month)[1])
    start = date(start_year, start_month, safe_start_day)
    next_year = start_year + 1
    safe_next_day = min(start_day, monthrange(next_year, start_month)[1])
    end = date(next_year, start_month, safe_next_day) - timedelta(days=1)
    return start, end, f"{start_year}-{next_year}"


def get_or_create_institution_settings(db: Session) -> InstitutionSettings:
    row = db.query(InstitutionSettings).filter(InstitutionSettings.id == 1).first()
    if row is None:
        row = InstitutionSettings(
            id=1,
            institution_name="FacultyFolio Institution",
            academic_year_start_month=6,
            academic_year_start_day=1,
            enable_financial_year=True,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def serialize_settings(row: InstitutionSettings) -> InstitutionSettingsResponse:
    cur_ay = get_current_academic_start_year(
        row.academic_year_start_month, row.academic_year_start_day
    )
    prev_ay = cur_ay - 1
    logo_exists = bool(row.logo_path and Path(row.logo_path).exists())
    return InstitutionSettingsResponse(
        id=row.id,
        institution_name=row.institution_name,
        has_logo=logo_exists,
        contact_email=row.contact_email,
        contact_phone=row.contact_phone,
        institution_address=row.institution_address,
        academic_year_start_month=row.academic_year_start_month,
        academic_year_start_day=row.academic_year_start_day,
        enable_financial_year=row.enable_financial_year,
        current_academic_year=cur_ay,
        current_academic_year_label=f"{cur_ay}-{cur_ay + 1}",
        previous_academic_year=prev_ay,
        previous_academic_year_label=f"{prev_ay}-{prev_ay + 1}",
        updated_at=row.updated_at,
    )


def serialize_public_info(row: InstitutionSettings) -> PublicInstitutionInfoResponse:
    logo_exists = bool(row.logo_path and Path(row.logo_path).exists())
    return PublicInstitutionInfoResponse(
        institution_name=row.institution_name,
        has_logo=logo_exists,
        contact_email=row.contact_email,
        contact_phone=row.contact_phone,
        institution_address=row.institution_address,
    )


def update_institution_settings(
    db: Session, payload: InstitutionSettingsUpdate
) -> InstitutionSettingsResponse:
    row = get_or_create_institution_settings(db)
    updates = payload.model_dump(exclude_unset=True)
    for key, val in updates.items():
        if key in {"contact_email", "contact_phone", "institution_address"}:
            setattr(row, key, val)
        elif val is not None:
            setattr(row, key, val)
    db.commit()
    db.refresh(row)
    return serialize_settings(row)


async def upload_institution_logo(
    db: Session, file: UploadFile
) -> InstitutionSettingsResponse:
    content = await file.read()
    max_bytes = 2 * 1024 * 1024
    if not content:
        raise BusinessValidationError("Logo file cannot be empty.")
    if len(content) > max_bytes:
        raise BusinessValidationError("Institution logo must not exceed 2 MB.")

    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        ext = ".png"
    elif content.startswith(b"\xff\xd8\xff"):
        ext = ".jpg"
    else:
        raise BusinessValidationError("Institution logo must be a valid PNG or JPG image.")

    branding_dir = _branding_dir()
    dest = (branding_dir / f"institution_logo_{uuid.uuid4().hex[:10]}{ext}").resolve()
    if dest.parent != branding_dir:
        raise BusinessValidationError("Invalid logo destination path.")

    row = get_or_create_institution_settings(db)
    old_path = Path(row.logo_path).resolve() if row.logo_path else None
    dest.write_bytes(content)

    row.logo_path = str(dest)
    db.commit()
    db.refresh(row)

    if old_path and old_path.exists() and old_path != dest:
        try:
            old_path.unlink()
        except OSError:
            pass
    return serialize_settings(row)


def delete_institution_logo(db: Session) -> InstitutionSettingsResponse:
    row = get_or_create_institution_settings(db)
    if row.logo_path:
        old = Path(row.logo_path)
        if old.exists():
            try:
                old.unlink()
            except OSError:
                pass
        row.logo_path = None
        db.commit()
        db.refresh(row)
    return serialize_settings(row)


def get_institution_logo_path(db: Session) -> Path:
    row = get_or_create_institution_settings(db)
    if not row.logo_path:
        raise NotFoundError("No institution logo has been uploaded.")
    path = Path(row.logo_path).resolve()
    branding_dir = _branding_dir()
    if path.parent != branding_dir or not path.exists():
        raise NotFoundError("Institution logo file was not found.")
    return path


def _normalize_expiry_datetime(value: datetime | date | None) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, date) and not isinstance(value, datetime):
        return datetime.combine(value, time(23, 59, 59), tzinfo=timezone.utc)
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def is_college_reg_expired(expires_at: datetime | None) -> bool:
    if expires_at is None:
        return False
    norm = (
        expires_at.replace(tzinfo=timezone.utc)
        if expires_at.tzinfo is None
        else expires_at.astimezone(timezone.utc)
    )
    return datetime.now(timezone.utc) > norm


def serialize_college_registration_settings(
    db: Session, row: InstitutionSettings | None = None
) -> CollegeRegistrationSettingsResponse:
    target = row or get_or_create_institution_settings(db)
    expired = is_college_reg_expired(target.college_reg_expires_at)
    user_count = (
        db.query(User)
        .filter(User.registration_method == "COLLEGE_PASSWORD")
        .count()
    )
    effective_count = max(int(target.college_reg_count or 0), int(user_count))
    has_hash = bool(target.college_reg_password_hash)
    return CollegeRegistrationSettingsResponse(
        enabled=bool(target.college_reg_enabled and has_hash),
        password_configured=has_hash,
        expires_at=target.college_reg_expires_at,
        is_expired=expired,
        password_updated_at=target.college_reg_password_updated_at,
        registered_count=effective_count,
    )


def get_public_college_registration_status(
    db: Session,
) -> CollegeRegistrationPublicStatusResponse:
    row = get_or_create_institution_settings(db)
    env_passkey = (get_settings().college_passkey or "").strip()
    has_hash = bool(row.college_reg_password_hash)
    expired = is_college_reg_expired(row.college_reg_expires_at)
    explicitly_disabled = (
        row.college_reg_password_updated_at is not None and not row.college_reg_enabled
    )
    active = (
        not explicitly_disabled
        and not expired
        and (bool(row.college_reg_enabled and has_hash) or bool(env_passkey))
    )
    return CollegeRegistrationPublicStatusResponse(
        enabled=active,
        password_configured=bool(has_hash or env_passkey),
        expires_at=row.college_reg_expires_at,
        is_expired=expired,
    )


def update_college_registration_password(
    db: Session, payload: CollegeRegistrationPasswordUpdateRequest
) -> CollegeRegistrationSettingsResponse:
    row = get_or_create_institution_settings(db)
    row.college_reg_password_hash = hash_password(payload.new_password)
    row.college_reg_password_updated_at = datetime.now(timezone.utc)
    row.college_reg_enabled = bool(payload.enable_immediately)
    if "expires_at" in payload.model_fields_set:
        row.college_reg_expires_at = _normalize_expiry_datetime(payload.expires_at)
    db.commit()
    db.refresh(row)
    return serialize_college_registration_settings(db, row)


def update_college_registration_status(
    db: Session, payload: CollegeRegistrationStatusUpdateRequest
) -> CollegeRegistrationSettingsResponse:
    row = get_or_create_institution_settings(db)
    if payload.enabled and not row.college_reg_password_hash:
        raise BusinessValidationError(
            "Set a College Registration Password before enabling college-password registration."
        )
    row.college_reg_enabled = bool(payload.enabled)
    if payload.clear_expiry:
        row.college_reg_expires_at = None
    elif "expires_at" in payload.model_fields_set:
        row.college_reg_expires_at = _normalize_expiry_datetime(payload.expires_at)
    db.commit()
    db.refresh(row)
    return serialize_college_registration_settings(db, row)


def revoke_college_registration_password(
    db: Session,
) -> CollegeRegistrationSettingsResponse:
    row = get_or_create_institution_settings(db)
    row.college_reg_password_hash = None
    row.college_reg_enabled = False
    row.college_reg_expires_at = None
    row.college_reg_password_updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(row)
    return serialize_college_registration_settings(db, row)
