from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.services import ai_summary_service
from app.services.ai_summary_service import AiSummaryPreviewResponse

router = APIRouter(prefix="/api/ai-summary", tags=["AI Summary"])


@router.get(
    "/faculty/{faculty_id}",
    response_model=AiSummaryPreviewResponse,
    summary="Get RBAC-protected appraisal summary preview for a faculty member",
)
def get_faculty_ai_summary_preview(
    faculty_id: int,
    year: int | None = Query(default=None, ge=1950, le=2100),
    tone: str = Query(default="appraisal"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AiSummaryPreviewResponse:
    """Return a role-authorized structured appraisal brief."""
    return ai_summary_service.build_ai_summary_preview(
        db=db,
        faculty_id=faculty_id,
        current_user=current_user,
        year=year,
        tone=tone,
        use_groq=False,
        save_history=False,
    )


@router.post(
    "/faculty/{faculty_id}/generate",
    response_model=AiSummaryPreviewResponse,
    summary="Generate and save an AI-powered appraisal summary (Groq + fallback)",
)
def generate_faculty_ai_summary(
    faculty_id: int,
    year: int | None = Query(default=None, ge=1950, le=2100),
    tone: str = Query(default="appraisal"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AiSummaryPreviewResponse:
    """Generate a Groq AI appraisal summary (or structured fallback) and save to report history."""
    return ai_summary_service.build_ai_summary_preview(
        db=db,
        faculty_id=faculty_id,
        current_user=current_user,
        year=year,
        tone=tone,
        use_groq=True,
        save_history=True,
    )
