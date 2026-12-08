from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_roles
from app.db.session import get_db
from app.models.user import User, UserRole
from app.schemas.document import DocumentResponse
from app.services import document_service

router = APIRouter(prefix="/api/documents", tags=["Documents"])

require_admin_or_faculty = require_roles(UserRole.ADMIN, UserRole.FACULTY)


@router.post(
    "/upload",
    response_model=DocumentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload a PDF, JPG, or PNG certificate/document",
)
async def upload_document(
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    document_type: str = Form(default="CERTIFICATE"),
    faculty_id: int | None = Form(default=None),
    fdp_record_id: int | None = Form(default=None),
    activity_id: int | None = Form(default=None),
    current_user: User = Depends(require_admin_or_faculty),
    db: Session = Depends(get_db),
) -> DocumentResponse:
    return await document_service.upload_document(
        db=db,
        file=file,
        current_user=current_user,
        title=title,
        document_type=document_type,
        faculty_id=faculty_id,
        fdp_record_id=fdp_record_id,
        activity_id=activity_id,
    )


@router.get(
    "",
    response_model=list[DocumentResponse],
    summary="List uploaded documents within caller's role scope",
)
def list_documents(
    faculty_id: int | None = Query(default=None),
    fdp_record_id: int | None = Query(default=None),
    activity_id: int | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[DocumentResponse]:
    return document_service.list_documents(
        db=db,
        current_user=current_user,
        faculty_id=faculty_id,
        fdp_record_id=fdp_record_id,
        activity_id=activity_id,
    )


@router.get(
    "/{document_id}/file",
    summary="Preview or download an authorized document file",
)
def download_document_file(
    document_id: int,
    download: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    doc, file_path = document_service.get_authorized_document_file(
        db, document_id, current_user=current_user
    )
    disposition = "attachment" if download else "inline"
    return FileResponse(
        path=str(file_path),
        media_type=doc.content_type,
        headers={
            "Content-Disposition": f'{disposition}; filename="{doc.original_filename}"'
        },
    )


@router.delete(
    "/{document_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete an uploaded document",
)
def delete_document(
    document_id: int,
    current_user: User = Depends(require_admin_or_faculty),
    db: Session = Depends(get_db),
) -> dict[str, int | str]:
    document_service.delete_document(db, document_id, current_user=current_user)
    return {"message": "Document deleted successfully.", "id": document_id}
