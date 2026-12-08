from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import sessionmaker

from app.core.config import get_settings
from app.db.session import Base, get_db
from app.main import create_app
from app.models.password_reset import PasswordResetToken
from app.services import email_service
from tests.conftest import login_headers


def _register_and_approve_faculty(
    client: TestClient,
    admin_client: TestClient,
    *,
    full_name: str,
    employee_id: str,
    department: str,
    designation: str,
    email: str,
    password: str,
) -> tuple[dict, dict[str, str]]:
    reg = client.post(
        "/api/auth/register-faculty",
        json={
            "full_name": full_name,
            "employee_id": employee_id,
            "department": department,
            "designation": designation,
            "email": email,
            "password": password,
            "confirm_password": password,
        },
    )
    assert reg.status_code == 201, reg.text
    user_id = reg.json()["id"]

    # Pending login rejected
    pending_attempt = client.post(
        "/api/auth/login",
        json={"email": email, "password": password, "expected_role": "FACULTY"},
    )
    assert pending_attempt.status_code == 403

    # Admin approves
    approved = admin_client.post(f"/api/users/{user_id}/approve")
    assert approved.status_code == 200
    headers = login_headers(client, email, password)
    return approved.json(), headers


def test_multi_faculty_isolation_fdps_achievements_documents_and_reports(
    client: TestClient, admin_client: TestClient
) -> None:
    user_a, headers_a = _register_and_approve_faculty(
        client,
        admin_client,
        full_name="Dr. Faculty Alpha",
        employee_id="FAC_A1",
        department="Computer Science",
        designation="Associate Professor",
        email="alpha.faculty@gmail.com",
        password="AlphaPassword123!",
    )
    user_b, headers_b = _register_and_approve_faculty(
        client,
        admin_client,
        full_name="Prof. Faculty Beta",
        employee_id="FAC_B1",
        department="Electronics",
        designation="Assistant Professor",
        email="beta.faculty@yahoo.com",
        password="BetaPassword123!",
    )

    fac_a_id = user_a["faculty_id"]
    fac_b_id = user_b["faculty_id"]

    # 1. Faculty A views and edits permitted profile fields; cannot edit employee_id or department
    me_a = client.get("/api/faculty/me", headers=headers_a)
    assert me_a.status_code == 200
    assert me_a.json()["employee_id"] == "FAC_A1"

    forbidden_self_edit = client.put(
        "/api/faculty/me",
        headers=headers_a,
        json={"department": "Physics"},
    )
    assert forbidden_self_edit.status_code == 422

    ok_self_edit = client.put(
        "/api/faculty/me",
        headers=headers_a,
        json={
            "qualification": "Ph.D. AI",
            "specialization": "Generative AI",
            "experience_years": 9.5,
        },
    )
    assert ok_self_edit.status_code == 200
    assert ok_self_edit.json()["qualification"] == "Ph.D. AI"

    # 2. Faculty A adds, views, and edits own FDP record (no Admin approval required -> immediately APPROVED)
    fdp_a_resp = client.post(
        "/api/fdps",
        headers=headers_a,
        json={
            "program_name": "Deep Learning & Transformers",
            "category": "Faculty Development Program",
            "duration_hours": 30,
            "start_date": "2025-02-01",
            "end_date": "2025-02-05",
            "year": 2025,
            "organizer": "AICTE ATAL",
            "description": "Hands-on LLM training",
        },
    )
    assert fdp_a_resp.status_code == 201
    fdp_a = fdp_a_resp.json()
    assert fdp_a["faculty_id"] == fac_a_id
    assert fdp_a["approval_status"] == "APPROVED"

    edit_fdp_a = client.put(
        f"/api/fdps/{fdp_a['id']}",
        headers=headers_a,
        json={"duration_hours": 35, "description": "Updated description"},
    )
    assert edit_fdp_a.status_code == 200
    assert edit_fdp_a.json()["duration_hours"] == 35.0
    assert edit_fdp_a.json()["approval_status"] == "APPROVED"

    # Immediately reflected on Faculty A dashboard & reports without Admin FDP approval
    dash_a = client.get("/api/dashboard", headers=headers_a)
    assert dash_a.status_code == 200
    assert dash_a.json()["approved_fdp_count"] == 1
    assert dash_a.json()["pending_fdp_count"] == 0
    assert dash_a.json()["total_fdp_hours"] == 35.0

    admin_bulk_after = admin_client.post(
        "/api/reports/bulk-individual",
        json={"scope": "selected", "faculty_ids": [fac_a_id], "include_pdf": True, "include_excel": False},
    )
    assert admin_bulk_after.status_code == 200
    assert admin_bulk_after.json()["success_count"] == 1

    # 3. Faculty A uploads a PDF certificate and downloads it
    pdf_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"
    up_resp = client.post(
        "/api/documents/upload",
        headers=headers_a,
        data={
            "title": "ATAL Certificate",
            "document_type": "FDP_CERTIFICATE",
            "fdp_record_id": str(fdp_a["id"]),
        },
        files={"file": ("atal_cert.pdf", pdf_bytes, "application/pdf")},
    )
    assert up_resp.status_code == 201
    doc_a = up_resp.json()
    assert doc_a["faculty_id"] == fac_a_id

    # Invalid fake file rejected
    bad_up = client.post(
        "/api/documents/upload",
        headers=headers_a,
        files={"file": ("bad.pdf", b"not-a-pdf", "application/pdf")},
    )
    assert bad_up.status_code == 422

    dl_a = client.get(f"/api/documents/{doc_a['id']}/file?download=true", headers=headers_a)
    assert dl_a.status_code == 200
    assert dl_a.content == pdf_bytes

    # 4. Faculty A adds an Academic Achievement
    act_resp = client.post(
        "/api/activities",
        headers=headers_a,
        json={
            "activity_type": "CONFERENCE",
            "title": "IEEE Symposium on NLP",
            "organization": "IEEE",
            "role_in_activity": "Presenter",
            "level": "International",
            "activity_date": "2025-03-10",
            "year": 2025,
        },
    )
    assert act_resp.status_code == 201
    act_a = act_resp.json()

    # 5. Faculty A generates AI Summary & PDF Appraisal Report
    ai_gen = client.post(
        f"/api/ai-summary/faculty/{fac_a_id}/generate",
        headers=headers_a,
    )
    assert ai_gen.status_code == 200
    assert ai_gen.json()["total_fdp_count"] == 1
    assert ai_gen.json()["total_activities"] == 1
    assert ai_gen.json()["saved_report_id"] is not None

    pdf_report = client.get(f"/api/reports/faculty/{fac_a_id}/pdf", headers=headers_a)
    assert pdf_report.status_code == 200
    assert pdf_report.headers["content-type"] == "application/pdf"
    assert pdf_report.content.startswith(b"%PDF-")

    hist_a = client.get("/api/reports/history", headers=headers_a)
    assert hist_a.status_code == 200
    assert len(hist_a.json()) == 3

    # 6. Faculty B CANNOT access ANY of Faculty A's records, documents, achievements, or reports
    assert client.get(f"/api/faculty/{fac_a_id}", headers=headers_b).status_code == 403
    assert client.get(f"/api/fdps/{fdp_a['id']}", headers=headers_b).status_code == 403
    assert client.get(f"/api/fdps/faculty/{fac_a_id}", headers=headers_b).status_code == 403
    assert client.put(f"/api/fdps/{fdp_a['id']}", headers=headers_b, json={"year": 2025}).status_code == 403
    assert client.delete(f"/api/fdps/{fdp_a['id']}", headers=headers_b).status_code == 403
    assert client.post("/api/fdps", headers=headers_b, json={
        "faculty_id": fac_a_id,
        "program_name": "Cross",
        "category": "Workshop",
        "duration_hours": 5,
        "start_date": "2025-01-01",
        "end_date": "2025-01-01",
        "year": 2025,
        "organizer": "Test",
    }).status_code == 403

    assert client.get(f"/api/documents/{doc_a['id']}/file", headers=headers_b).status_code == 403
    assert client.delete(f"/api/documents/{doc_a['id']}", headers=headers_b).status_code == 403
    assert client.get(f"/api/documents?faculty_id={fac_a_id}", headers=headers_b).status_code == 403
    assert client.post(
        "/api/documents/upload",
        headers=headers_b,
        data={"fdp_record_id": str(fdp_a["id"])},
        files={"file": ("b.pdf", pdf_bytes, "application/pdf")},
    ).status_code == 403

    assert client.get(f"/api/activities/{act_a['id']}", headers=headers_b).status_code == 403
    assert client.delete(f"/api/activities/{act_a['id']}", headers=headers_b).status_code == 403
    assert client.get(f"/api/ai-summary/faculty/{fac_a_id}", headers=headers_b).status_code == 403
    assert client.get(f"/api/reports/faculty/{fac_a_id}/pdf", headers=headers_b).status_code == 403
    assert client.get(f"/api/reports/history?faculty_id={fac_a_id}", headers=headers_b).status_code == 403
    assert client.get("/api/reports/history", headers=headers_b).json() == []

    # 7. Admin can access BOTH Faculty A and Faculty B records, documents, and PDFs
    all_fac = admin_client.get("/api/faculty").json()
    assert {f["id"] for f in all_fac} >= {fac_a_id, fac_b_id}
    assert admin_client.get(f"/api/documents/{doc_a['id']}/file").status_code == 200
    assert admin_client.get(f"/api/reports/faculty/{fac_a_id}/pdf").status_code == 200
    assert admin_client.get(f"/api/reports/faculty/{fac_b_id}/pdf").status_code == 200

    # 8. Faculty A can delete their own FDP record
    assert client.delete(f"/api/fdps/{fdp_a['id']}", headers=headers_a).status_code == 200


def test_forgot_password_email_delivery_and_single_use_reset(
    client: TestClient,
    admin_client: TestClient,
    db_session_factory: sessionmaker,
    monkeypatch,
) -> None:
    _, fac_headers = _register_and_approve_faculty(
        client,
        admin_client,
        full_name="Dr. Reset Tester",
        employee_id="FAC_RST1",
        department="CSE",
        designation="Professor",
        email="reset.tester@gmail.com",
        password="OldPassword123!",
    )

    # Without SMTP config, endpoint reports missing config clearly and never leaks email existence
    unconf = client.post(
        "/api/auth/forgot-password",
        json={"email": "reset.tester@gmail.com"},
    )
    assert unconf.status_code == 200
    assert unconf.json()["email_service_configured"] is False
    assert "SMTP_HOST" in unconf.json()["missing_config_keys"]

    # Configure SMTP and capture outgoing email
    sent_messages: list[dict] = []

    def fake_send_email(*, recipient_email, full_name, reset_url, expire_minutes):
        sent_messages.append(
            {
                "to": recipient_email,
                "name": full_name,
                "url": reset_url,
                "expire": expire_minutes,
            }
        )
        return True

    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_FROM_EMAIL", "noreply@facultyfolio.edu")
    get_settings.cache_clear()
    monkeypatch.setattr(email_service, "send_password_reset_email", fake_send_email)

    req_reset = client.post(
        "/api/auth/forgot-password",
        json={"email": "reset.tester@gmail.com"},
    )
    assert req_reset.status_code == 200
    assert req_reset.json()["email_service_configured"] is True
    assert len(sent_messages) == 1

    match = re.search(r"token=([A-Za-z0-9_-]+)", sent_messages[0]["url"])
    assert match is not None
    raw_token = match.group(1)

    # Reset password using token
    reset_resp = client.post(
        "/api/auth/reset-password",
        json={
            "token": raw_token,
            "new_password": "NewPassword456!",
            "confirm_password": "NewPassword456!",
        },
    )
    assert reset_resp.status_code == 200

    # Prior JWT session is invalidated & old password fails
    assert client.get("/api/auth/me", headers=fac_headers).status_code == 401
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "reset.tester@gmail.com", "password": "OldPassword123!"},
        ).status_code
        == 401
    )

    # Reusing the same token fails
    reuse_resp = client.post(
        "/api/auth/reset-password",
        json={
            "token": raw_token,
            "new_password": "AnotherPassword789!",
            "confirm_password": "AnotherPassword789!",
        },
    )
    assert reuse_resp.status_code == 422

    # Logging in with new password succeeds
    new_headers = login_headers(client, "reset.tester@gmail.com", "NewPassword456!")
    assert client.get("/api/faculty/me", headers=new_headers).status_code == 200

    # Expired token rejected
    sent_messages.clear()
    client.post("/api/auth/forgot-password", json={"email": "reset.tester@gmail.com"})
    expired_token = re.search(r"token=([A-Za-z0-9_-]+)", sent_messages[0]["url"]).group(1)
    db = db_session_factory()
    try:
        row = db.query(PasswordResetToken).filter(PasswordResetToken.used_at.is_(None)).first()
        row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
        db.commit()
    finally:
        db.close()

    assert (
        client.post(
            "/api/auth/reset-password",
            json={
                "token": expired_token,
                "new_password": "ExpiredTry789!",
                "confirm_password": "ExpiredTry789!",
            },
        ).status_code
        == 422
    )
    get_settings.cache_clear()


def test_data_persists_across_app_restart(tmp_path: Path, monkeypatch) -> None:
    db_file = tmp_path / "persist_test.db"
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path / "uploads"))
    monkeypatch.setenv("INITIAL_ADMIN_EMAIL", "persist.admin@college.edu")
    monkeypatch.setenv("INITIAL_ADMIN_PASSWORD", "PersistAdmin123!")
    get_settings.cache_clear()

    def build_test_app():
        engine = create_engine(
            f"sqlite:///{db_file}", connect_args={"check_same_thread": False}
        )

        @event.listens_for(Engine, "connect")
        def _fk(conn, _rec):
            if "sqlite3" in type(conn).__module__:
                c = conn.cursor()
                c.execute("PRAGMA foreign_keys=ON")
                c.close()

        SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
        import app.models  # noqa: F401
        from app.core.bootstrap import bootstrap_admin_from_env

        Base.metadata.create_all(bind=engine)
        db = SessionLocal()
        try:
            bootstrap_admin_from_env(db)
        finally:
            db.close()

        def override_db():
            s = SessionLocal()
            try:
                yield s
            finally:
                s.close()

        app = create_app()
        app.dependency_overrides[get_db] = override_db
        return app, engine

    # Run 1: create Faculty, FDP, Activity
    app1, eng1 = build_test_app()
    with TestClient(app1) as c1:
        adm_hdrs = login_headers(c1, "persist.admin@college.edu", "PersistAdmin123!")
        fac = c1.post(
            "/api/faculty",
            headers=adm_hdrs,
            json={
                "faculty_name": "Dr. Persist",
                "employee_id": "PER001",
                "department": "CSE",
                "designation": "Professor",
                "email": "persist@college.edu",
            },
        ).json()
        c1.post(
            "/api/fdps",
            headers=adm_hdrs,
            json={
                "faculty_id": fac["id"],
                "program_name": "Persistent FDP",
                "category": "Workshop",
                "duration_hours": 18,
                "start_date": "2025-01-01",
                "end_date": "2025-01-03",
                "year": 2025,
                "organizer": "AICTE",
            },
        )
    eng1.dispose()

    # Run 2 (simulated server restart): verify records persist intact
    app2, eng2 = build_test_app()
    with TestClient(app2) as c2:
        adm_hdrs2 = login_headers(c2, "persist.admin@college.edu", "PersistAdmin123!")
        fac_list = c2.get("/api/faculty", headers=adm_hdrs2).json()
        fdp_list = c2.get("/api/fdps", headers=adm_hdrs2).json()
        assert len(fac_list) == 1
        assert fac_list[0]["employee_id"] == "PER001"
        assert len(fdp_list) == 1
        assert fdp_list[0]["program_name"] == "Persistent FDP"
    eng2.dispose()
    get_settings.cache_clear()
