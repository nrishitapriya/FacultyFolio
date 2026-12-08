from datetime import date
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.db.session import get_db
from app.models.user import User
from app.services import rag_service
from app.services.rag_service import RagStatusResponse, RagSummaryResponse

router = APIRouter(prefix="/api/rag", tags=["RAG GenAI"])


@router.get(
    "/status",
    response_model=RagStatusResponse,
    summary="Inspect persistent vector store status and indexed chunk count (Admin only)",
)
def get_rag_status(
    _admin: User = Depends(require_admin),
) -> RagStatusResponse:
    return rag_service.get_rag_status()


@router.post(
    "/reindex",
    response_model=RagStatusResponse,
    summary="Rebuild or refresh the persistent ChromaDB vector index (Admin only)",
)
def reindex_rag_store(
    faculty_id: int | None = Query(default=None),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> RagStatusResponse:
    return rag_service.reindex_all(db, faculty_id=faculty_id)


@router.post(
    "/faculty/{faculty_id}/summary",
    response_model=RagSummaryResponse,
    summary="Generate an evidence-grounded RAG summary for one faculty member",
)
def generate_faculty_rag_summary(
    faculty_id: int,
    period_type: str = Query(default="all"),
    year: int | None = Query(default=None, ge=1950, le=2100),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RagSummaryResponse:
    return rag_service.generate_rag_faculty_summary(
        db,
        faculty_id,
        current_user=current_user,
        year=year,
        period_type=period_type,
        start_date=start_date,
        end_date=end_date,
        use_groq=True,
    )


@router.post(
    "/college-insights",
    response_model=RagSummaryResponse,
    summary="Generate institution-wide RAG insights grounded in DB & ChromaDB (Admin only)",
)
def generate_college_rag_insights(
    department: str | None = Query(default=None),
    period_type: str = Query(default="all"),
    year: int | None = Query(default=None, ge=1950, le=2100),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> RagSummaryResponse:
    return rag_service.generate_rag_college_insights(
        db,
        current_user=admin,
        department=department,
        year=year,
        period_type=period_type,
        start_date=start_date,
        end_date=end_date,
        use_groq=True,
    )
