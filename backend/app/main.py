from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.bootstrap import bootstrap_admin_from_env
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.db.session import SessionLocal, get_db, init_db
from app.routers import (
    activities_router,
    ai_summary_router,
    analytics_router,
    auth_router,
    dashboard_router,
    documents_router,
    faculty_router,
    fdp_router,
    rag_router,
    reports_router,
    settings_router,
    users_router,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Validate security/Groq configuration, initialize tables, and bootstrap initial Admin."""
    settings = get_settings()
    settings.validate_production_security()
    settings.validate_groq_configuration()
    init_db()
    db = SessionLocal()
    try:
        bootstrap_admin_from_env(db)
    finally:
        db.close()
    yield


def create_app() -> FastAPI:
    """Application factory configuring CORS, error handlers, and API routers."""
    settings = get_settings()

    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=settings.app_description,
        lifespan=lifespan,
        openapi_tags=[
            {"name": "Health", "description": "Service health check endpoint."},
            {"name": "Authentication", "description": "Sign in, Faculty registration, password reset, and logout."},
            {"name": "User Management", "description": "Admin-only user account and registration management."},
            {"name": "Faculty", "description": "Role-scoped faculty profiles and self-service profile updates."},
            {"name": "FDP Records", "description": "Role-scoped FDP records and submission review."},
            {"name": "Academic Activities", "description": "Workshops, conferences, certifications, seminars, and research."},
            {"name": "Documents", "description": "Secure certificate and document uploads/downloads."},
            {"name": "Dashboard", "description": "Role-scoped KPIs and statistics."},
            {"name": "Analytics", "description": "Admin college-wide and department performance analytics."},
            {"name": "RAG GenAI", "description": "Persistent ChromaDB retrieval and Groq-powered insights."},
            {"name": "AI Summary", "description": "Role-scoped Groq AI and structured appraisal summaries."},
            {"name": "Reports", "description": "PDF, Excel, bulk ZIP report downloads, and report history."},
            {"name": "Settings", "description": "Institutional branding and academic year configuration."},
        ],
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.middleware("http")
    async def attach_instance_header(request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Backend-Instance"] = get_settings().resolved_instance_id
        return response

    register_exception_handlers(application)

    @application.get("/health", tags=["Health"], summary="Health check")
    def health_check() -> dict[str, str]:
        return {"status": "ok"}

    @application.get("/api/health", tags=["Health"], summary="Instance-aware liveness health check")
    def api_health_check() -> dict[str, str]:
        return {
            "status": "ok",
            "instance": get_settings().resolved_instance_id,
        }

    def _readiness_check(db: Session):
        active_settings = get_settings()
        try:
            db.execute(text("SELECT 1"))
            upload_path = Path(active_settings.upload_dir)
            upload_path.mkdir(parents=True, exist_ok=True)
            if not upload_path.exists():
                raise RuntimeError("Shared upload storage directory is unavailable.")
            return {
                "status": "ready",
                "database": "connected",
                "storage": "accessible",
                "instance": active_settings.resolved_instance_id,
            }
        except Exception as exc:
            return JSONResponse(
                status_code=503,
                content={
                    "status": "unhealthy",
                    "database": "error",
                    "detail": str(exc)[:180],
                    "instance": active_settings.resolved_instance_id,
                },
            )

    @application.get("/health/ready", tags=["Health"], summary="Readiness probe (DB & shared storage)")
    def health_ready(db: Session = Depends(get_db)):
        return _readiness_check(db)

    @application.get("/api/health/ready", tags=["Health"], summary="API readiness probe (DB & shared storage)")
    def api_health_ready(db: Session = Depends(get_db)):
        return _readiness_check(db)

    application.include_router(auth_router)
    application.include_router(users_router)
    application.include_router(faculty_router)
    application.include_router(fdp_router)
    application.include_router(activities_router)
    application.include_router(documents_router)
    application.include_router(dashboard_router)
    application.include_router(analytics_router)
    application.include_router(ai_summary_router)
    application.include_router(rag_router)
    application.include_router(reports_router)
    application.include_router(settings_router)

    return application


app = create_app()
