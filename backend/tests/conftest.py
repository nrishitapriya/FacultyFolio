from collections.abc import Generator
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import Base, get_db
from app.main import create_app
from app.models.user import User, UserRole


@pytest.fixture()
def test_context(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[tuple[TestClient, sessionmaker], None, None]:
    """Provide an unauthenticated TestClient and sessionmaker over isolated DB & upload dir."""
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path / "uploads"))
    monkeypatch.setenv("VECTOR_STORE_DIR", str(tmp_path / "chroma_db"))
    monkeypatch.setenv("COLLEGE_PASSKEY", "")
    get_settings.cache_clear()
    from app.services.auth_service import reset_college_reg_rate_limiter
    from app.services.rag_service import reset_vector_client_cache

    reset_college_reg_rate_limiter()
    reset_vector_client_cache()

    db_file = tmp_path / "test_fds.db"
    test_engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(Engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record) -> None:
        if "sqlite3" in type(dbapi_connection).__module__:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=test_engine
    )
    import app.models  # noqa: F401

    Base.metadata.create_all(bind=test_engine)

    def override_get_db() -> Generator[Session, None, None]:
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client, TestingSessionLocal

    app.dependency_overrides.clear()
    test_engine.dispose()
    reset_vector_client_cache()
    get_settings.cache_clear()


@pytest.fixture()
def client(test_context: tuple[TestClient, sessionmaker]) -> TestClient:
    """Unauthenticated TestClient fixture."""
    test_client, _ = test_context
    return test_client


@pytest.fixture()
def db_session_factory(test_context: tuple[TestClient, sessionmaker]) -> sessionmaker:
    """Expose TestingSessionLocal for seeding test users."""
    _, session_factory = test_context
    return session_factory


def login_headers(client: TestClient, email: str, password: str) -> dict[str, str]:
    """Log in via /api/auth/login and return Bearer Authorization headers."""
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def admin_client(
    client: TestClient, db_session_factory: sessionmaker
) -> TestClient:
    """Return a TestClient pre-authenticated as an ADMIN user."""
    db = db_session_factory()
    try:
        admin = User(
            full_name="Test Admin",
            email="admin@college.edu",
            password_hash=hash_password("AdminPass123!"),
            role=UserRole.ADMIN.value,
            is_active=True,
        )
        db.add(admin)
        db.commit()
    finally:
        db.close()

    headers = login_headers(client, "admin@college.edu", "AdminPass123!")
    client.headers.update(headers)
    return client
