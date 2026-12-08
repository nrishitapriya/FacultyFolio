from pathlib import Path
import uuid
from fastapi import UploadFile
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.dependencies import ensure_faculty_profile_link, ensure_hod_department
from app.core.exceptions import (
    BusinessValidationError,
    ForbiddenError,
    NotFoundError,
)
from app.models.academic_activity import AcademicActivity
from app.models.document import Document
from app.models.faculty import Faculty
from app.models.fdp_record import FDPRecord
from app.models.user import User, UserRole
from app.schemas.document import DocumentResponse
from app.services.faculty_service import ensure_faculty_read_access, get_faculty_or_404

ALLOWED_EXTENSIONS = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
}
ALLOWED_CONTENT_TYPES = {"application/pdf", "image/jpeg", "image/jpg", "image/png"}


def _validate_magic_bytes(raw_bytes: bytes, ext: str) -> None:
    """Verify file header signature matches PDF, JPEG, or PNG."""
    if ext == ".pdf" and not raw_bytes.startswith(b"%PDF-"):
        raise BusinessValidationError("Uploaded file is not a valid PDF document.")
    if ext in (".jpg", ".jpeg") and not raw_bytes.startswith(b"\xff\xd8\xff"):
        raise BusinessValidationError("Uploaded file is not a valid JPG/JPEG image.")
    if ext == ".png" and not raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        raise BusinessValidationError("Uploaded file is not a valid PNG image.")


def _serialize_document(doc: Document) -> DocumentResponse:
    return DocumentResponse(
        id=doc.id,
        faculty_id=doc.faculty_id,
        faculty_name=doc.faculty.faculty_name if doc.faculty else None,
        fdp_record_id=doc.fdp_record_id,
        activity_id=doc.activity_id,
        title=doc.title,
        document_type=doc.document_type,
        original_filename=doc.original_filename,
        content_type=doc.content_type,
        file_size_bytes=doc.file_size_bytes,
        uploaded_at=doc.uploaded_at,
    )


def _get_document_or_404(db: Session, document_id: int) -> Document:
    doc = (
        db.query(Document)
        .options(joinedload(Document.faculty))
        .filter(Document.id == document_id)
        .first()
    )
    if not doc:
        raise NotFoundError(f"Document with id={document_id} was not found.")
    return doc


async def upload_document(
    db: Session,
    file: UploadFile,
    current_user: User,
    title: str | None = None,
    document_type: str = "CERTIFICATE",
    faculty_id: int | None = None,
    fdp_record_id: int | None = None,
    activity_id: int | None = None,
) -> DocumentResponse:
    """Validate and store a PDF/JPG/PNG certificate securely, enforcing ownership."""
    if current_user.role == UserRole.FACULTY.value:
        own_id = ensure_faculty_profile_link(current_user)
        if faculty_id is not None and faculty_id != own_id:
            raise ForbiddenError("You can only upload documents for your own profile.")
        target_faculty_id = own_id
    elif current_user.role == UserRole.ADMIN.value:
        target_faculty_id = faculty_id
    else:
        raise ForbiddenError("You do not have permission to upload documents.")

    if fdp_record_id is not None:
        fdp = db.query(FDPRecord).filter(FDPRecord.id == fdp_record_id).first()
        if not fdp:
            raise NotFoundError(f"FDP record with id={fdp_record_id} was not found.")
        if current_user.role == UserRole.FACULTY.value and fdp.faculty_id != target_faculty_id:
            raise ForbiddenError("You cannot attach documents to another faculty member's FDP.")
        if target_faculty_id is None:
            target_faculty_id = fdp.faculty_id
        elif target_faculty_id != fdp.faculty_id:
            raise BusinessValidationError("fdp_record_id does not belong to the specified faculty.")

    if activity_id is not None:
        act = db.query(AcademicActivity).filter(AcademicActivity.id == activity_id).first()
        if not act:
            raise NotFoundError(f"Academic activity with id={activity_id} was not found.")
        if current_user.role == UserRole.FACULTY.value and act.faculty_id != target_faculty_id:
            raise ForbiddenError("You cannot attach documents to another faculty member's achievement.")
        if target_faculty_id is None:
            target_faculty_id = act.faculty_id
        elif target_faculty_id != act.faculty_id:
            raise BusinessValidationError("activity_id does not belong to the specified faculty.")

    if target_faculty_id is None:
        raise BusinessValidationError("faculty_id is required when uploading a standalone document.")

    get_faculty_or_404(db, target_faculty_id)

    original_name = Path(file.filename or "").name
    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise BusinessValidationError("Only PDF, JPG, JPEG, and PNG files are supported.")

    declared_type = (file.content_type or "").lower()
    if declared_type and declared_type not in ALLOWED_CONTENT_TYPES:
        raise BusinessValidationError("Unsupported file content type. Upload PDF, JPG, or PNG.")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise BusinessValidationError("Uploaded file is empty.")

    settings = get_settings()
    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    if len(raw_bytes) > max_bytes:
        raise BusinessValidationError(
            f"File exceeds the maximum allowed size of {settings.max_upload_size_mb} MB."
        )

    _validate_magic_bytes(raw_bytes, ext)

    stored_name = f"{uuid.uuid4().hex}{ext}"
    faculty_dir = Path(settings.upload_dir).resolve() / f"faculty_{target_faculty_id}"
    faculty_dir.mkdir(parents=True, exist_ok=True)
    target_path = faculty_dir / stored_name
    target_path.write_bytes(raw_bytes)

    canonical_content_type = ALLOWED_EXTENSIONS[ext]
    clean_title = (title or "").strip() or original_name
    clean_doc_type = (document_type or "CERTIFICATE").strip().upper() or "CERTIFICATE"

    doc = Document(
        faculty_id=target_faculty_id,
        uploaded_by_user_id=current_user.id,
        fdp_record_id=fdp_record_id,
        activity_id=activity_id,
        title=clean_title[:200],
        document_type=clean_doc_type[:60],
        original_filename=original_name[:255] or stored_name,
        stored_filename=stored_name,
        content_type=canonical_content_type,
        file_size_bytes=len(raw_bytes),
        storage_path=str(target_path),
    )
    db.add(doc)
    db.commit()
    try:
        from app.services import rag_service

        rag_service.sync_faculty_profile(db, target_faculty_id)
    except Exception:
        pass
    return _serialize_document(_get_document_or_404(db, doc.id))


def list_documents(
    db: Session,
    current_user: User,
    faculty_id: int | None = None,
    fdp_record_id: int | None = None,
    activity_id: int | None = None,
) -> list[DocumentResponse]:
    """List document metadata scoped strictly to the caller's permissions."""
    query = (
        db.query(Document)
        .join(Document.faculty)
        .options(joinedload(Document.faculty))
    )

    if current_user.role == UserRole.HOD.value:
        hod_dept = ensure_hod_department(current_user)
        if faculty_id is not None:
            target = get_faculty_or_404(db, faculty_id)
            ensure_faculty_read_access(target, current_user)
        query = query.filter(func.lower(Faculty.department) == hod_dept.lower())
    elif current_user.role == UserRole.FACULTY.value:
        own_id = ensure_faculty_profile_link(current_user)
        if faculty_id is not None and faculty_id != own_id:
            raise ForbiddenError("You can only access your own uploaded documents.")
        if fdp_record_id is not None:
            fdp = db.query(FDPRecord).filter(FDPRecord.id == fdp_record_id).first()
            if fdp and fdp.faculty_id != own_id:
                raise ForbiddenError("You cannot access another faculty member's documents.")
        if activity_id is not None:
            act = db.query(AcademicActivity).filter(AcademicActivity.id == activity_id).first()
            if act and act.faculty_id != own_id:
                raise ForbiddenError("You cannot access another faculty member's documents.")
        query = query.filter(Document.faculty_id == own_id)

    if faculty_id is not None:
        query = query.filter(Document.faculty_id == faculty_id)
    if fdp_record_id is not None:
        query = query.filter(Document.fdp_record_id == fdp_record_id)
    if activity_id is not None:
        query = query.filter(Document.activity_id == activity_id)

    rows = query.order_by(Document.uploaded_at.desc(), Document.id.desc()).all()
    return [_serialize_document(row) for row in rows]


def get_authorized_document_file(
    db: Session, document_id: int, current_user: User
) -> tuple[Document, Path]:
    """Verify RBAC ownership and return (Document, resolved Path) for download/preview."""
    doc = _get_document_or_404(db, document_id)
    if doc.faculty is None:
        raise NotFoundError("Associated faculty profile no longer exists.")
    ensure_faculty_read_access(doc.faculty, current_user)

    file_path = Path(doc.storage_path).resolve()
    upload_root = Path(get_settings().upload_dir).resolve()
    if upload_root not in file_path.parents or not file_path.is_file():
        raise NotFoundError("Stored document file could not be found on disk.")

    return doc, file_path


def delete_document(db: Session, document_id: int, current_user: User) -> None:
    """Delete a document record and its stored file (Admin or owning Faculty)."""
    doc = _get_document_or_404(db, document_id)
    if current_user.role == UserRole.FACULTY.value:
        own_id = ensure_faculty_profile_link(current_user)
        if doc.faculty_id != own_id:
            raise ForbiddenError("You can only delete your own uploaded documents.")
    elif current_user.role != UserRole.ADMIN.value:
        raise ForbiddenError("You do not have permission to delete documents.")

    file_path = Path(doc.storage_path)
    db.delete(doc)
    db.commit()
    if file_path.is_file():
        file_path.unlink(missing_ok=True)
    try:
        from app.services import rag_service

        rag_service.remove_source_from_index(f"document:{document_id}")
    except Exception:
        pass
