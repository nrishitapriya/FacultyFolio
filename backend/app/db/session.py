from collections.abc import Generator
from pathlib import Path
import time
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, declarative_base, sessionmaker

from app.core.config import get_settings

Base = declarative_base()


def _ensure_sqlite_directory(database_url: str) -> None:
    """Create parent folder for file-backed SQLite databases if missing."""
    prefix = "sqlite:///"
    if not database_url.startswith(prefix):
        return
    raw_path = database_url[len(prefix) :]
    if not raw_path or raw_path == ":memory:":
        return
    db_path = Path(raw_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)


@event.listens_for(Engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
    """Ensure SQLite enforces FKs and WAL/busy-timeout concurrency for multi-instance reads."""
    module_name = type(dbapi_connection).__module__
    if "sqlite3" in module_name:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA busy_timeout=15000")
        try:
            cursor.execute("PRAGMA journal_mode=WAL")
        except Exception:
            pass
        cursor.close()


settings = get_settings()
db_url = settings.normalized_database_url
_ensure_sqlite_directory(db_url)

connect_args = (
    {"check_same_thread": False, "timeout": 15.0}
    if db_url.startswith("sqlite")
    else {}
)
engine = create_engine(db_url, connect_args=connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def _add_missing_columns(
    target_engine: Engine, table_name: str, columns: dict[str, str]
) -> None:
    inspector = inspect(target_engine)
    if table_name not in inspector.get_table_names():
        return
    existing_columns = {col["name"] for col in inspector.get_columns(table_name)}
    with target_engine.begin() as conn:
        for col_name, col_def in columns.items():
            if col_name not in existing_columns:
                conn.execute(
                    text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}")
                )


def _apply_safe_column_upgrades(target_engine: Engine) -> None:
    """Add any missing non-breaking columns to existing tables without dropping data."""
    _add_missing_columns(
        target_engine,
        "USERS",
        {
            "token_version": "INTEGER NOT NULL DEFAULT 1",
            "is_active": "BOOLEAN NOT NULL DEFAULT 1",
            "approval_status": "VARCHAR(20) NOT NULL DEFAULT 'APPROVED'",
            "registration_method": "VARCHAR(30) NOT NULL DEFAULT 'ADMIN_APPROVAL'",
        },
    )
    _add_missing_columns(
        target_engine,
        "FACULTY",
        {
            "phone": "VARCHAR(30)",
            "qualification": "VARCHAR(150)",
            "specialization": "VARCHAR(200)",
            "experience_years": "FLOAT",
            "bio": "TEXT",
        },
    )
    _add_missing_columns(
        target_engine,
        "FDP_RECORDS",
        {
            "description": "TEXT",
            "approval_status": "VARCHAR(20) NOT NULL DEFAULT 'APPROVED'",
            "created_at": "DATETIME",
        },
    )
    _add_missing_columns(
        target_engine,
        "GENERATED_REPORTS",
        {
            "batch_id": "VARCHAR(64)",
            "department": "VARCHAR(100)",
            "period_label": "VARCHAR(120)",
            "date_from": "DATE",
            "date_to": "DATE",
            "file_format": "VARCHAR(20) NOT NULL DEFAULT 'PDF'",
            "generation_status": "VARCHAR(20) NOT NULL DEFAULT 'COMPLETED'",
            "file_name": "VARCHAR(255)",
            "storage_path": "VARCHAR(500)",
            "error_message": "TEXT",
        },
    )
    _add_missing_columns(
        target_engine,
        "INSTITUTION_SETTINGS",
        {
            "contact_email": "VARCHAR(200)",
            "contact_phone": "VARCHAR(50)",
            "institution_address": "VARCHAR(400)",
            "college_reg_password_hash": "VARCHAR(255)",
            "college_reg_enabled": "BOOLEAN NOT NULL DEFAULT 0",
            "college_reg_expires_at": "DATETIME",
            "college_reg_password_updated_at": "DATETIME",
            "college_reg_count": "INTEGER NOT NULL DEFAULT 0",
        },
    )
    _migrate_generated_reports_nullable_faculty(target_engine)


def _migrate_generated_reports_nullable_faculty(target_engine: Engine) -> None:
    """Safely allow NULL faculty_id on GENERATED_REPORTS in SQLite without losing rows."""
    if not str(target_engine.url).startswith("sqlite"):
        return
    inspector = inspect(target_engine)
    table_names = set(inspector.get_table_names())
    if "GENERATED_REPORTS" not in table_names:
        return

    # Recover rows if an earlier partial run left GENERATED_REPORTS_OLD behind
    if "GENERATED_REPORTS_OLD" in table_names:
        old_cols = {c["name"] for c in inspector.get_columns("GENERATED_REPORTS_OLD")}
        new_cols = {c["name"] for c in inspector.get_columns("GENERATED_REPORTS")}
        shared = [c for c in new_cols if c in old_cols]
        if shared:
            csv = ", ".join(shared)
            with target_engine.begin() as conn:
                conn.execute(
                    text(
                        f"INSERT OR IGNORE INTO GENERATED_REPORTS ({csv}) SELECT {csv} FROM GENERATED_REPORTS_OLD"
                    )
                )
                conn.execute(text("DROP TABLE GENERATED_REPORTS_OLD"))
        inspector = inspect(target_engine)

    cols = inspector.get_columns("GENERATED_REPORTS")
    fac_col = next((c for c in cols if c["name"] == "faculty_id"), None)
    if not fac_col or fac_col.get("nullable", True):
        return

    col_names = [c["name"] for c in cols]
    col_csv = ", ".join(col_names)
    with target_engine.begin() as conn:
        conn.execute(text("PRAGMA foreign_keys=OFF"))
        conn.execute(text("DROP TABLE IF EXISTS GENERATED_REPORTS_NEW"))
        conn.execute(
            text(
                """
                CREATE TABLE GENERATED_REPORTS_NEW (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    batch_id VARCHAR(64),
                    faculty_id INTEGER REFERENCES FACULTY(id) ON DELETE CASCADE,
                    department VARCHAR(100),
                    generated_by_user_id INTEGER REFERENCES USERS(id) ON DELETE SET NULL,
                    report_title VARCHAR(255) NOT NULL,
                    report_type VARCHAR(40) NOT NULL,
                    scope_year INTEGER,
                    period_label VARCHAR(120),
                    date_from DATE,
                    date_to DATE,
                    file_format VARCHAR(20) NOT NULL DEFAULT 'PDF',
                    generation_status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
                    file_name VARCHAR(255),
                    storage_path VARCHAR(500),
                    error_message TEXT,
                    total_fdp_count INTEGER NOT NULL DEFAULT 0,
                    total_fdp_hours FLOAT NOT NULL DEFAULT 0.0,
                    total_activities INTEGER NOT NULL DEFAULT 0,
                    summary_text TEXT NOT NULL,
                    ai_source VARCHAR(40) NOT NULL DEFAULT 'structured_fallback',
                    groq_model VARCHAR(100),
                    created_at DATETIME NOT NULL
                )
                """
            )
        )
        conn.execute(
            text(
                f"INSERT INTO GENERATED_REPORTS_NEW ({col_csv}) SELECT {col_csv} FROM GENERATED_REPORTS"
            )
        )
        conn.execute(text("DROP TABLE GENERATED_REPORTS"))
        conn.execute(text("ALTER TABLE GENERATED_REPORTS_NEW RENAME TO GENERATED_REPORTS"))
        conn.execute(text("PRAGMA foreign_keys=ON"))


def init_db() -> None:
    """Import ORM models, create missing tables, and apply safe column upgrades."""
    import app.models  # noqa: F401

    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
    last_exc: Exception | None = None
    for attempt in range(6):
        try:
            Base.metadata.create_all(bind=engine, checkfirst=True)
            _apply_safe_column_upgrades(engine)
            return
        except OperationalError as exc:
            last_exc = exc
            msg = str(exc).lower()
            if "locked" in msg or "already exists" in msg or "duplicate column" in msg:
                time.sleep(0.2 * (attempt + 1))
                continue
            raise
    if last_exc is not None:
        raise last_exc


def get_db() -> Generator[Session, None, None]:
    """Yield a scoped SQLAlchemy session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
