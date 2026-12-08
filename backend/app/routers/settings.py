from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.db.session import get_db
from app.models.user import User
from app.schemas.settings import (
    CollegeRegistrationPasswordUpdateRequest,
    CollegeRegistrationSettingsResponse,
    CollegeRegistrationStatusUpdateRequest,
    InstitutionSettingsResponse,
    InstitutionSettingsUpdate,
    PublicInstitutionInfoResponse,
)
from app.services import settings_service

router = APIRouter(prefix="/api/settings", tags=["Settings"])


@router.get(
    "/public",
    response_model=PublicInstitutionInfoResponse,
    summary="Get non-sensitive public institution branding & contact info for the landing page",
)
def get_public_institution_info(
    db: Session = Depends(get_db),
) -> PublicInstitutionInfoResponse:
    row = settings_service.get_or_create_institution_settings(db)
    return settings_service.serialize_public_info(row)


@router.get(
    "/public/logo",
    summary="Fetch public institution logo if configured",
)
def get_public_institution_logo(
    db: Session = Depends(get_db),
) -> FileResponse:
    logo_path = settings_service.get_institution_logo_path(db)
    media_type = "image/png" if logo_path.suffix.lower() == ".png" else "image/jpeg"
    return FileResponse(path=str(logo_path), media_type=media_type)


@router.get(
    "/institution",
    response_model=InstitutionSettingsResponse,
    summary="Get institutional branding and reporting period configuration",
)
def get_institution_settings(
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> InstitutionSettingsResponse:
    row = settings_service.get_or_create_institution_settings(db)
    return settings_service.serialize_settings(row)


@router.put(
    "/institution",
    response_model=InstitutionSettingsResponse,
    summary="Update institutional settings (Admin only)",
)
def update_institution_settings(
    payload: InstitutionSettingsUpdate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> InstitutionSettingsResponse:
    return settings_service.update_institution_settings(db, payload)


@router.post(
    "/institution/logo",
    response_model=InstitutionSettingsResponse,
    summary="Upload institution logo PNG/JPG (Admin only)",
)
async def upload_institution_logo(
    file: UploadFile = File(...),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> InstitutionSettingsResponse:
    return await settings_service.upload_institution_logo(db, file)


@router.get(
    "/institution/logo",
    summary="Fetch uploaded institution logo",
)
def get_institution_logo(
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    logo_path = settings_service.get_institution_logo_path(db)
    media_type = "image/png" if logo_path.suffix.lower() == ".png" else "image/jpeg"
    return FileResponse(path=str(logo_path), media_type=media_type)


@router.delete(
    "/institution/logo",
    response_model=InstitutionSettingsResponse,
    summary="Remove institution logo (Admin only)",
)
def delete_institution_logo(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> InstitutionSettingsResponse:
    return settings_service.delete_institution_logo(db)


@router.get(
    "/college-registration",
    response_model=CollegeRegistrationSettingsResponse,
    summary="Get College Registration Password settings metadata (Admin only)",
)
def get_college_registration_settings(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> CollegeRegistrationSettingsResponse:
    return settings_service.serialize_college_registration_settings(db)


@router.put(
    "/college-registration/password",
    response_model=CollegeRegistrationSettingsResponse,
    summary="Set or change the hashed College Registration Password (Admin only)",
)
def set_college_registration_password(
    payload: CollegeRegistrationPasswordUpdateRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> CollegeRegistrationSettingsResponse:
    return settings_service.update_college_registration_password(db, payload)


@router.patch(
    "/college-registration/status",
    response_model=CollegeRegistrationSettingsResponse,
    summary="Enable/disable or configure expiry for college-password registration (Admin only)",
)
def update_college_registration_status(
    payload: CollegeRegistrationStatusUpdateRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> CollegeRegistrationSettingsResponse:
    return settings_service.update_college_registration_status(db, payload)


@router.delete(
    "/college-registration/password",
    response_model=CollegeRegistrationSettingsResponse,
    summary="Revoke the College Registration Password and disable self-activation (Admin only)",
)
def revoke_college_registration_password(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> CollegeRegistrationSettingsResponse:
    return settings_service.revoke_college_registration_password(db)
