import logging
from functools import lru_cache
import socket
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEV_DEFAULT_JWT_SECRET = "dev-only-change-me-via-JWT_SECRET_KEY-env-var-32chars"
DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"
DEPRECATED_GROQ_MODELS = {"llama-3.3-70b-versatile"}
_startup_logger = logging.getLogger(__name__)


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    app_name: str = "Individual Faculty Development Summary API"
    app_version: str = "1.0.0"
    app_description: str = (
        "Role-based REST API for consolidating faculty profiles, FDP records, "
        "academic achievements, certificates, and appraisal reports."
    )
    environment: str = "development"
    instance_id: str = ""
    database_url: str = "sqlite:///./data/fds.db"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    frontend_base_url: str = "http://localhost:5173"

    jwt_secret_key: str = _DEV_DEFAULT_JWT_SECRET
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    password_reset_expire_minutes: int = 20

    initial_admin_name: str | None = None
    initial_admin_email: str | None = None
    initial_admin_password: str | None = None
    college_passkey: str = ""

    groq_api_key: str = ""
    groq_model: str = DEFAULT_GROQ_MODEL

    upload_dir: str = "./data/uploads"
    max_upload_size_mb: int = 5
    vector_store_dir: str = "./data/chroma_db"
    rag_chunk_size: int = 500
    rag_chunk_overlap: int = 80
    rag_top_k: int = 12

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""
    smtp_use_tls: bool = True

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def normalized_database_url(self) -> str:
        """Normalize Render PostgreSQL URLs to SQLAlchemy psycopg3 driver URLs."""
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql+psycopg://", 1)
        if url.startswith("postgresql://") and "+psycopg" not in url:
            return url.replace("postgresql://", "postgresql+psycopg://", 1)
        return url

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a clean list."""
        origins = [origin.strip() for origin in self.cors_origins.split(",")]
        return [origin for origin in origins if origin]

    @property
    def resolved_instance_id(self) -> str:
        """Return INSTANCE_ID if configured, otherwise host/container identifier."""
        cleaned = (self.instance_id or "").strip()
        return cleaned or socket.gethostname()

    @property
    def is_smtp_configured(self) -> bool:
        """Return True when SMTP host and sender address are configured."""
        return bool(self.smtp_host.strip() and self.smtp_from_email.strip())

    @property
    def resolved_groq_model(self) -> str:
        """Return configured GROQ_MODEL, falling back to DEFAULT_GROQ_MODEL if unset."""
        model = (self.groq_model or "").strip()
        return model or DEFAULT_GROQ_MODEL

    def validate_groq_configuration(self) -> str:
        """Log active Groq model configuration at startup without exposing secrets."""
        raw_model = (self.groq_model or "").strip()
        has_key = bool(
            self.groq_api_key
            and self.groq_api_key.strip()
            and self.groq_api_key.strip() != "your_groq_api_key_here"
        )
        if not raw_model:
            _startup_logger.warning(
                "[Startup Groq Check] GROQ_MODEL is not set; defaulting to %s (groq_api_key_configured=%s).",
                DEFAULT_GROQ_MODEL,
                has_key,
            )
            return DEFAULT_GROQ_MODEL
        if raw_model in DEPRECATED_GROQ_MODELS:
            _startup_logger.warning(
                "[Startup Groq Check] Configured GROQ_MODEL='%s' is deprecated/unavailable; prefer '%s'.",
                raw_model,
                DEFAULT_GROQ_MODEL,
            )
        else:
            _startup_logger.info(
                "[Startup Groq Check] Active GROQ_MODEL='%s' (groq_api_key_configured=%s).",
                raw_model,
                has_key,
            )
        if not has_key:
            _startup_logger.warning(
                "[Startup Groq Check] GROQ_API_KEY is missing or placeholder; RAG endpoints will use grounded retrieval fallback."
            )
        return raw_model

    def validate_production_security(self) -> None:
        """Ensure production deployments never run with default or weak JWT secrets."""
        if self.environment.lower() == "production":
            if (
                not self.jwt_secret_key
                or self.jwt_secret_key == _DEV_DEFAULT_JWT_SECRET
                or len(self.jwt_secret_key) < 32
            ):
                raise RuntimeError(
                    "JWT_SECRET_KEY must be configured with at least 32 characters in production."
                )


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
