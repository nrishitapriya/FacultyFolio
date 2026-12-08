from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from sqlalchemy import text

from tests.conftest import login_headers


def test_college_registration_password_full_workflow_and_security(
    client: TestClient, admin_client: TestClient, test_context
) -> None:
    _client, SessionLocal = test_context

    # Seed two Faculty profiles + HOD account
    fac_cse = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Dr.Meenakshi Iyer",
            "employee_id": "CSE901",
            "department": "CSE",
            "designation": "Professor",
            "email": "meenakshi901@college.edu",
        },
    ).json()
    fac_ece = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Prof. Rohan Das",
            "employee_id": "ECE902",
            "department": "ECE",
            "designation": "Assistant Professor",
            "email": "rohan902@college.edu",
        },
    ).json()
    fac_pending = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Dr. Shruti Nair",
            "employee_id": "MECH903",
            "department": "MECH",
            "designation": "Associate Professor",
            "email": "shruti903@college.edu",
        },
    ).json()

    admin_client.post(
        "/api/users",
        json={
            "full_name": "CSE HOD",
            "email": "hod.cse901@college.edu",
            "password": "HodPassword123!",
            "role": "HOD",
            "department": "CSE",
        },
    )
    hod_headers = login_headers(client, "hod.cse901@college.edu", "HodPassword123!")

    # 1. Initially disabled: public status returns disabled, registration rejects with exact message
    pub_init = client.get("/api/auth/college-registration-status")
    assert pub_init.status_code == 200
    assert pub_init.json()["enabled"] is False
    assert pub_init.json()["password_configured"] is False

    disabled_attempt = client.post(
        "/api/auth/register-faculty/college-password",
        json={
            "full_name": "Dr. Meenakshi Iyer",
            "employee_id": "CSE901",
            "department": "CSE",
            "email": "meenakshi.personal@gmail.com",
            "password": "FacultyPass123!",
            "confirm_password": "FacultyPass123!",
            "college_registration_password": "AnyPassword123!",
        },
    )
    assert disabled_attempt.status_code == 403
    assert (
        disabled_attempt.json()["detail"]
        == "College password registration is currently disabled. Please contact the Administrator."
    )

    # 11. Non-Admin users cannot access registration settings (use clean unauthenticated client headers)
    assert (
        client.get(
            "/api/settings/college-registration", headers={"Authorization": ""}
        ).status_code
        == 401
    )
    assert (
        client.get("/api/settings/college-registration", headers=hod_headers).status_code
        == 403
    )
    assert (
        client.put(
            "/api/settings/college-registration/password",
            headers=hod_headers,
            json={
                "new_password": "Unauthorized123!",
                "confirm_password": "Unauthorized123!",
            },
        ).status_code
        == 403
    )

    # 1. Admin sets College Registration Password -> stored hashed, never exposed
    shared_secret_1 = "CampusKey@2026!"
    set_resp = admin_client.put(
        "/api/settings/college-registration/password",
        json={
            "new_password": shared_secret_1,
            "confirm_password": shared_secret_1,
            "enable_immediately": True,
        },
    )
    assert set_resp.status_code == 200, set_resp.text
    set_data = set_resp.json()
    assert set_data["enabled"] is True
    assert set_data["password_configured"] is True
    assert set_data["password_updated_at"] is not None
    assert set_data["registered_count"] == 0
    assert shared_secret_1 not in str(set_data)

    # Verify hashed password in DB (never plain text)
    with SessionLocal() as db:
        row = db.execute(
            text(
                "SELECT college_reg_password_hash FROM INSTITUTION_SETTINGS WHERE id = 1"
            )
        ).first()
        assert row is not None
        assert row[0] and row[0] != shared_secret_1 and row[0].startswith("$2")

    # 3. Admin disables then re-enables registration
    dis_resp = admin_client.patch(
        "/api/settings/college-registration/status",
        json={"enabled": False},
    )
    assert dis_resp.status_code == 200
    assert dis_resp.json()["enabled"] is False

    en_resp = admin_client.patch(
        "/api/settings/college-registration/status",
        json={"enabled": True},
    )
    assert en_resp.status_code == 200
    assert en_resp.json()["enabled"] is True

    # 2. Admin changes College Registration Password -> old rejected, new works
    shared_secret_2 = "CampusKey@2027!"
    chg_resp = admin_client.put(
        "/api/settings/college-registration/password",
        json={
            "new_password": shared_secret_2,
            "confirm_password": shared_secret_2,
            "enable_immediately": True,
        },
    )
    assert chg_resp.status_code == 200

    # 5. Old / incorrect password rejected
    bad_pw = client.post(
        "/api/auth/register-faculty/college-password",
        json={
            "full_name": "Dr. Meenakshi Iyer",
            "employee_id": "CSE901",
            "department": "CSE",
            "email": "meenakshi.personal@gmail.com",
            "password": "FacultyPass123!",
            "confirm_password": "FacultyPass123!",
            "college_registration_password": shared_secret_1,
        },
    )
    assert bad_pw.status_code == 401
    assert "Invalid College Passkey" in bad_pw.json()["detail"]

    # 6. Invalid Employee ID rejected
    bad_emp = client.post(
        "/api/auth/register-faculty/college-password",
        json={
            "full_name": "Nobody",
            "employee_id": "NOPE999",
            "department": "CSE",
            "email": "nobody@gmail.com",
            "password": "FacultyPass123!",
            "confirm_password": "FacultyPass123!",
            "college_registration_password": shared_secret_2,
        },
    )
    assert bad_emp.status_code == 404
    assert bad_emp.json()["detail"] == "Employee ID not found. Please verify your details."

    # 7. Department mismatch rejected
    bad_dept = client.post(
        "/api/auth/register-faculty/college-password",
        json={
            "full_name": "Dr. Meenakshi Iyer",
            "employee_id": "CSE901",
            "department": "ECE",
            "email": "meenakshi.personal@gmail.com",
            "password": "FacultyPass123!",
            "confirm_password": "FacultyPass123!",
            "college_registration_password": shared_secret_2,
        },
    )
    assert bad_dept.status_code == 422
    assert "Department does not match" in bad_dept.json()["detail"]

    # Extra/supplied role escalation field rejected by schema (never trusted)
    priv_esc = client.post(
        "/api/auth/register-faculty/college-password",
        json={
            "full_name": "Dr. Meenakshi Iyer",
            "employee_id": "CSE901",
            "department": "CSE",
            "email": "meenakshi.personal@gmail.com",
            "password": "FacultyPass123!",
            "confirm_password": "FacultyPass123!",
            "college_registration_password": shared_secret_2,
            "role": "ADMIN",
        },
    )
    assert priv_esc.status_code == 422

    # 4. Valid College Password + matching Employee ID + matching Department succeeds
    ok_reg = client.post(
        "/api/auth/register-faculty/college-password",
        json={
            "full_name": "Dr. Meenakshi Iyer",
            "employee_id": "cse901",
            "department": "cse",
            "email": "meenakshi.personal@gmail.com",
            "password": "FacultyPass123!",
            "confirm_password": "FacultyPass123!",
            "college_registration_password": shared_secret_2,
        },
    )
    assert ok_reg.status_code == 201, ok_reg.text
    ok_data = ok_reg.json()
    assert ok_data["message"] == "Registration Successful! Please Login."
    assert ok_data["approval_status"] == "APPROVED"
    assert ok_data["registration_method"] == "COLLEGE_PASSWORD"
    assert ok_data["department"] == "CSE"

    # Admin metadata reflects count == 1
    meta_after = admin_client.get("/api/settings/college-registration").json()
    assert meta_after["registered_count"] == 1

    # 8. Duplicate registration (same email or same employee ID) prevented
    dup_email = client.post(
        "/api/auth/register-faculty/college-password",
        json={
            "full_name": "Prof. Rohan Das",
            "employee_id": "ECE902",
            "department": "ECE",
            "email": "meenakshi.personal@gmail.com",
            "password": "FacultyPass123!",
            "confirm_password": "FacultyPass123!",
            "college_registration_password": shared_secret_2,
        },
    )
    assert dup_email.status_code == 409

    dup_emp = client.post(
        "/api/auth/register-faculty/college-password",
        json={
            "full_name": "Dr. Meenakshi Clone",
            "employee_id": "CSE901",
            "department": "CSE",
            "email": "meenakshi.clone@gmail.com",
            "password": "FacultyPass123!",
            "confirm_password": "FacultyPass123!",
            "college_registration_password": shared_secret_2,
        },
    )
    assert dup_emp.status_code == 409

    # 9. Automatically activated Faculty can immediately log in & reach Faculty Dashboard & Profile
    fac_headers = login_headers(client, "meenakshi.personal@gmail.com", "FacultyPass123!")
    me_res = client.get("/api/auth/me", headers=fac_headers).json()
    assert me_res["role"] == "FACULTY"
    assert me_res["faculty_id"] == fac_cse["id"]
    assert me_res["approval_status"] == "APPROVED"
    assert me_res["is_active"] is True
    assert client.get("/api/dashboard", headers=fac_headers).status_code == 200
    assert client.get("/api/faculty/me", headers=fac_headers).status_code == 200
    assert client.get(f"/api/faculty/{fac_cse['id']}", headers=fac_headers).status_code == 200
    assert client.get(f"/api/faculty/{fac_ece['id']}", headers=fac_headers).status_code == 403
    assert (
        client.get("/api/settings/college-registration", headers=fac_headers).status_code
        == 403
    )

    # 10. Option A (Admin Approval) STILL remains PENDING until approved by Admin
    pending_reg = client.post(
        "/api/auth/register-faculty",
        json={
            "full_name": "Dr. Shruti Nair",
            "employee_id": fac_pending["employee_id"],
            "email": "shruti.personal@gmail.com",
            "password": "FacultyPass123!",
            "confirm_password": "FacultyPass123!",
        },
    )
    assert pending_reg.status_code == 201
    assert pending_reg.json()["approval_status"] == "PENDING"
    assert (
        pending_reg.json()["message"]
        == "Registration successful. Your account is awaiting Administrator approval."
    )
    assert (
        client.post(
            "/api/auth/login",
            json={
                "email": "shruti.personal@gmail.com",
                "password": "FacultyPass123!",
                "expected_role": "FACULTY",
            },
        ).status_code
        == 403
    )

    # Change Password security & functionality tests
    assert (
        client.post(
            "/api/auth/change-password",
            headers={"Authorization": ""},
            json={
                "current_password": "FacultyPass123!",
                "new_password": "NewFacultyPass123!",
                "confirm_new_password": "NewFacultyPass123!",
            },
        ).status_code
        == 401
    )

    # Incorrect current password rejected
    assert (
        client.post(
            "/api/auth/change-password",
            headers=fac_headers,
            json={
                "current_password": "WrongCurrentPassword!",
                "new_password": "NewFacultyPass123!",
                "confirm_new_password": "NewFacultyPass123!",
            },
        ).status_code
        == 401
    )

    # Reusing current password rejected
    assert (
        client.post(
            "/api/auth/change-password",
            headers=fac_headers,
            json={
                "current_password": "FacultyPass123!",
                "new_password": "FacultyPass123!",
                "confirm_new_password": "FacultyPass123!",
            },
        ).status_code
        == 422
    )

    # Mismatched confirm password rejected
    assert (
        client.post(
            "/api/auth/change-password",
            headers=fac_headers,
            json={
                "current_password": "FacultyPass123!",
                "new_password": "NewFacultyPass123!",
                "confirm_new_password": "DifferentPass123!",
            },
        ).status_code
        == 422
    )

    # Valid change password succeeds -> old password rejected, new password works
    cp_ok = client.post(
        "/api/auth/change-password",
        headers=fac_headers,
        json={
            "current_password": "FacultyPass123!",
            "new_password": "NewFacultyPass123!",
            "confirm_new_password": "NewFacultyPass123!",
        },
    )
    assert cp_ok.status_code == 200
    assert cp_ok.json()["message"] == "Password updated successfully."

    assert (
        client.post(
            "/api/auth/login",
            json={"email": "meenakshi.personal@gmail.com", "password": "FacultyPass123!"},
        ).status_code
        == 401
    )
    login_new = login_headers(
        client, "meenakshi.personal@gmail.com", "NewFacultyPass123!"
    )
    assert client.get("/api/auth/me", headers=login_new).status_code == 200

    # UI regression check: LoginPage renders ONLY College Password registration (Admin Approval removed)
    from pathlib import Path

    repo_root = Path(__file__).resolve().parents[2]
    login_jsx = (repo_root / "frontend" / "src" / "pages" / "LoginPage.jsx").read_text(
        encoding="utf-8"
    )
    assert "New Faculty Registration" in login_jsx
    assert "College Passkey" in login_jsx
    assert "HOD" not in login_jsx
    assert "Register with Admin Approval" not in login_jsx
    assert "registerFaculty(" not in login_jsx
    assert "2000" in login_jsx and "regRedirecting" in login_jsx
    landing_jsx = (repo_root / "frontend" / "src" / "pages" / "LandingPage.jsx").read_text(
        encoding="utf-8"
    )
    assert "ADMIN LOGIN" in landing_jsx
    assert "FACULTY LOGIN" in landing_jsx
    assert "Enter" in landing_jsx
    assert "Sign In" not in landing_jsx
    assert "HOD" not in landing_jsx
    app_jsx = (repo_root / "frontend" / "src" / "App.jsx").read_text(encoding="utf-8")
    assert 'path="/register"' in app_jsx
    assert 'path="/hod"' not in app_jsx
    my_profile_jsx = (
        repo_root / "frontend" / "src" / "pages" / "MyProfilePage.jsx"
    ).read_text(encoding="utf-8")
    assert "Change Password" in my_profile_jsx
    assert "cp-current" in my_profile_jsx

    # Expiry check -> expired college password blocks registration
    past_exp = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    exp_resp = admin_client.patch(
        "/api/settings/college-registration/status",
        json={"enabled": True, "expires_at": past_exp},
    )
    assert exp_resp.status_code == 200
    assert exp_resp.json()["is_expired"] is True
    assert (
        client.post(
            "/api/auth/register-faculty/college-password",
            json={
                "full_name": "Prof. Rohan Das",
                "employee_id": "ECE902",
                "department": "ECE",
                "email": "rohan.personal@gmail.com",
                "password": "FacultyPass123!",
                "confirm_password": "FacultyPass123!",
                "college_registration_password": shared_secret_2,
            },
        ).status_code
        == 403
    )

    # Clear expiry -> trigger brute-force rate limit (5 failed attempts -> 6th returns 429)
    assert (
        admin_client.patch(
            "/api/settings/college-registration/status",
            json={"enabled": True, "clear_expiry": True},
        ).status_code
        == 200
    )
    for _ in range(4):
        r = client.post(
            "/api/auth/register-faculty/college-password",
            json={
                "full_name": "Prof. Rohan Das",
                "employee_id": "ECE902",
                "department": "ECE",
                "email": "rohan.personal@gmail.com",
                "password": "FacultyPass123!",
                "confirm_password": "FacultyPass123!",
                "college_registration_password": "WrongGuessPassword",
            },
        )
        assert r.status_code == 401
    # 5th previous failure already happened above -> next attempt hits 429
    rate_limited = client.post(
        "/api/auth/register-faculty/college-password",
        json={
            "full_name": "Prof. Rohan Das",
            "employee_id": "ECE902",
            "department": "ECE",
            "email": "rohan.personal@gmail.com",
            "password": "FacultyPass123!",
            "confirm_password": "FacultyPass123!",
            "college_registration_password": shared_secret_2,
        },
    )
    assert rate_limited.status_code == 429

    # Revoke password clears hash & disables registration
    rev_resp = admin_client.delete("/api/settings/college-registration/password")
    assert rev_resp.status_code == 200
    assert rev_resp.json()["password_configured"] is False
    assert rev_resp.json()["enabled"] is False


def test_qr_new_faculty_registration_with_env_passkey_auto_creates_faculty_and_updates_admin_dashboard(
    client: TestClient, admin_client: TestClient, monkeypatch
) -> None:
    from app.core.config import get_settings

    # Configure COLLEGE_PASSKEY purely via backend environment variable (QR deployment mode)
    monkeypatch.setenv("COLLEGE_PASSKEY", "SecureCampusPasskey#2026")
    get_settings.cache_clear()

    pub_status = client.get("/api/auth/college-registration-status", headers={"Authorization": ""})
    assert pub_status.status_code == 200
    assert pub_status.json()["enabled"] is True

    # Seed existing HOD account to verify HOD + ADMIN login unaffected
    assert (
        admin_client.post(
            "/api/users",
            json={
                "full_name": "ECE HOD",
                "email": "hod.ece@college.edu",
                "password": "HodPassword123!",
                "role": "HOD",
                "department": "ECE",
            },
        ).status_code
        == 201
    )
    hod_login = client.post(
        "/api/auth/login",
        headers={"Authorization": ""},
        json={
            "email": "hod.ece@college.edu",
            "password": "HodPassword123!",
            "expected_role": "HOD",
        },
    )
    assert hod_login.status_code == 200
    assert hod_login.json()["user"]["role"] == "HOD"

    # Reject incorrect passkey and password mismatch without creating any faculty profile
    assert (
        client.post(
            "/api/auth/register-faculty/college-password",
            headers={"Authorization": ""},
            json={
                "full_name": "Dr. Wrong Key",
                "email": "wrongkey@college.edu",
                "department": "CSE",
                "designation": "Assistant Professor",
                "password": "Password123!",
                "confirm_password": "Password123!",
                "college_passkey": "WrongPasskey",
            },
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/auth/register-faculty/college-password",
            headers={"Authorization": ""},
            json={
                "full_name": "Dr. Mismatch",
                "email": "mismatch@college.edu",
                "department": "CSE",
                "designation": "Assistant Professor",
                "password": "Password123!",
                "confirm_password": "Different123!",
                "college_passkey": "SecureCampusPasskey#2026",
            },
        ).status_code
        == 422
    )

    # Register TWO brand-new faculty independently using the same passkey (no pre-seeded FACULTY row!)
    r1 = client.post(
        "/api/auth/register-faculty/college-password",
        headers={"Authorization": ""},
        json={
            "full_name": "Dr. Kavya Menon",
            "email": "kavya.menon@college.edu",
            "department": "Computer Science",
            "designation": "Assistant Professor",
            "password": "KavyaPassword123!",
            "confirm_password": "KavyaPassword123!",
            "college_passkey": "SecureCampusPasskey#2026",
        },
    )
    assert r1.status_code == 201, r1.text
    r1_data = r1.json()
    assert r1_data["message"] == "Registration Successful! Please Login."
    assert r1_data["approval_status"] == "APPROVED"

    r2 = client.post(
        "/api/auth/register-faculty/college-password",
        headers={"Authorization": ""},
        json={
            "full_name": "Prof. Aditya Kulkarni",
            "email": "aditya.k@college.edu",
            "department": "ECE",
            "designation": "Associate Professor",
            "password": "AdityaPassword123!",
            "confirm_password": "AdityaPassword123!",
            "college_passkey": "SecureCampusPasskey#2026",
        },
    )
    assert r2.status_code == 201, r2.text
    assert r1_data["employee_id"] != r2.json()["employee_id"]

    # Duplicate email prevented (no duplicate faculty created)
    dup = client.post(
        "/api/auth/register-faculty/college-password",
        headers={"Authorization": ""},
        json={
            "full_name": "Dr. Kavya Clone",
            "email": "kavya.menon@college.edu",
            "department": "Computer Science",
            "designation": "Professor",
            "password": "KavyaPassword123!",
            "confirm_password": "KavyaPassword123!",
            "college_passkey": "SecureCampusPasskey#2026",
        },
    )
    assert dup.status_code == 409

    # Newly registered faculty logs in with FACULTY role & sees own profile details
    kavya_login = client.post(
        "/api/auth/login",
        headers={"Authorization": ""},
        json={
            "email": "kavya.menon@college.edu",
            "password": "KavyaPassword123!",
            "expected_role": "FACULTY",
        },
    )
    assert kavya_login.status_code == 200
    assert kavya_login.json()["user"]["role"] == "FACULTY"
    kavya_headers = {"Authorization": f"Bearer {kavya_login.json()['access_token']}"}
    me = client.get("/api/faculty/me", headers=kavya_headers).json()
    assert me["faculty_name"] == "Dr. Kavya Menon"
    assert me["email"] == "kavya.menon@college.edu"
    assert me["department"] == "Computer Science"
    assert me["designation"] == "Assistant Professor"
    assert client.get("/api/dashboard", headers=kavya_headers).status_code == 200

    # Admin Dashboard & Faculty Management automatically display BOTH newly registered faculty
    fac_list = admin_client.get("/api/faculty").json()
    by_email = {f["email"]: f for f in fac_list}
    assert "kavya.menon@college.edu" in by_email
    assert "aditya.k@college.edu" in by_email
    assert by_email["kavya.menon@college.edu"]["registration_method"] == "COLLEGE_PASSWORD"
    assert by_email["kavya.menon@college.edu"]["designation"] == "Assistant Professor"

    analytics = admin_client.get("/api/analytics/performance").json()
    overview_emails = {row["email"]: row for row in analytics["faculty_overview"]}
    assert "kavya.menon@college.edu" in overview_emails
    assert "aditya.k@college.edu" in overview_emails
    assert (
        overview_emails["kavya.menon@college.edu"]["registration_method"]
        == "COLLEGE_PASSWORD"
    )
    get_settings.cache_clear()
