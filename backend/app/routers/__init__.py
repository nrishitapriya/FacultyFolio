"""API routers package."""

from app.routers.activities import router as activities_router
from app.routers.ai_summary import router as ai_summary_router
from app.routers.analytics import router as analytics_router
from app.routers.auth import router as auth_router
from app.routers.dashboard import router as dashboard_router
from app.routers.documents import router as documents_router
from app.routers.faculty import router as faculty_router
from app.routers.fdp import router as fdp_router
from app.routers.rag import router as rag_router
from app.routers.reports import router as reports_router
from app.routers.settings import router as settings_router
from app.routers.users import router as users_router

__all__ = [
    "activities_router",
    "ai_summary_router",
    "analytics_router",
    "auth_router",
    "dashboard_router",
    "documents_router",
    "faculty_router",
    "fdp_router",
    "rag_router",
    "reports_router",
    "settings_router",
    "users_router",
]
