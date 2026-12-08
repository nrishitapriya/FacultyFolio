from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.core.bootstrap import bootstrap_admin_from_env
from app.core.config import get_settings
from app.core.security import hash_password
from app.models.user import User, UserRole
from tests.conftest import login_headers


def _seed_institution(admin_client: TestClient) -> dict:
    """Create CSE and ECE faculty, FDP records, plus HOD and Faculty accounts."""
    cse_fac_1 = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Dr. Priya Nair",
            "employee_id": "CSE001",
            "department": "CSE",
            "designation": "Associate Professor",
            "email": "priya.cse@college.edu",
        },
    ).json()
    cse_fac_2 = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Prof. Rohan Das",
            "employee_id": "CSE002",
            "department": "CSE",
            "designation": "Assistant Professor",
            "email": "rohan.cse@college.edu",
        },
    ).json()
    ece_fac = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Dr. Suresh Iyer",
            "employee_id": "ECE001",
            "department": "ECE",
            "designation": "Professor",
            "email": "suresh.ece@college.edu",
        },
    ).json()

    cse_fdp_1 = admin_client.post(
        "/api/fdps",
        json={
            "faculty_id": cse_fac_1["id"],
            "program_name": "AI & ML Systems",
            "category": "FDP",
            "duration_hours": 30,
            "start_date": "2025-01-10",
            "end_date": "2025-01-15",
            "year": 2025,
            "organizer": "AICTE",
        },
    ).json()
    cse_fdp_2 = admin_client.post(
        "/api/fdps",
        json={
            "faculty_id": cse_fac_2["id"],
            "program_name": "Distributed Databases",
            "category": "Workshop",
            "duration_hours": 15,
            "start_date": "2024-08-05",
            "end_date": "2024-08-07",
            "year": 2024,
            "organizer": "NPTEL",
        },
    ).json()
    ece_fdp = admin_client.post(
        "/api/fdps",
        json={
            "faculty_id": ece_fac["id"],
            "program_name": "VLSI Verification",
            "category": "FDP",
            "duration_hours": 40,
            "start_date": "2025-03-01",
            "end_date": "2025-03-06",
            "year": 2025,
            "organizer": "IEEE",
        },
    ).json()

    hod_user = admin_client.post(
        "/api/users",
        json={
            "full_name": "Dr. CSE Head",
            "email": "hod.cse@college.edu",
            "password": "HodPassword123!",
            "role": "HOD",
            "department": "CSE",
        },
    ).json()
    fac_user = admin_client.post(
        "/api/users",
        json={
            "full_name": "Dr. Priya Nair",
            "email": "priya.cse@college.edu",
            "password": "FacPassword123!",
            "role": "FACULTY",
            "faculty_id": cse_fac_1["id"],
        },
    ).json()

    return {
        "cse_fac_1": cse_fac_1,
        "cse_fac_2": cse_fac_2,
        "ece_fac": ece_fac,
        "cse_fdp_1": cse_fdp_1,
        "cse_fdp_2": cse_fdp_2,
        "ece_fdp": ece_fdp,
        "hod_user": hod_user,
        "fac_user": fac_user,
    }


def test_unauthenticated_access_blocked_and_no_self_register(client: TestClient) -> None:
    protected_gets = [
        "/api/auth/me",
        "/api/users",
        "/api/faculty",
        "/api/faculty/1",
        "/api/fdps",
        "/api/fdps/1",
        "/api/fdps/faculty/1",
        "/api/dashboard",
        "/api/dashboard/categories",
        "/api/dashboard/years",
        "/api/ai-summary/faculty/1",
    ]
    for path in protected_gets:
        assert client.get(path).status_code == 401, f"Expected 401 for {path}"

    assert (
        client.post(
            "/api/auth/register",
            json={"email": "hacker@college.edu", "password": "Password123!"},
        ).status_code
        == 404
    )


def test_login_logout_and_deactivation(
    client: TestClient, db_session_factory: sessionmaker
) -> None:
    db = db_session_factory()
    try:
        user = User(
            full_name="Auth User",
            email="authuser@college.edu",
            password_hash=hash_password("ValidPass123!"),
            role=UserRole.ADMIN.value,
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        user_id = user.id
    finally:
        db.close()

    bad_login = client.post(
        "/api/auth/login",
        json={"email": "authuser@college.edu", "password": "WrongPassword"},
    )
    assert bad_login.status_code == 401

    headers = login_headers(client, "authuser@college.edu", "ValidPass123!")
    me_resp = client.get("/api/auth/me", headers=headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "authuser@college.edu"

    # Logout revokes active JWT server-side
    logout_resp = client.post("/api/auth/logout", headers=headers)
    assert logout_resp.status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 401

    # Re-login and test account deactivation
    new_headers = login_headers(client, "authuser@college.edu", "ValidPass123!")
    target = client.post(
        "/api/users",
        headers=new_headers,
        json={
            "full_name": "CSE HOD",
            "email": "hod2@college.edu",
            "password": "HodPassword123!",
            "role": "HOD",
            "department": "CSE",
        },
    ).json()
    hod_headers = login_headers(client, "hod2@college.edu", "HodPassword123!")
    assert client.get("/api/auth/me", headers=hod_headers).status_code == 200

    # Self-deactivation rejected
    assert (
        client.patch(
            f"/api/users/{user_id}/status",
            headers=new_headers,
            json={"is_active": False},
        ).status_code
        == 422
    )

    # Admin deactivates HOD -> existing token and future login blocked
    deact = client.patch(
        f"/api/users/{target['id']}/status",
        headers=new_headers,
        json={"is_active": False},
    )
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False
    assert client.get("/api/auth/me", headers=hod_headers).status_code == 403
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "hod2@college.edu", "password": "HodPassword123!"},
        ).status_code
        == 403
    )


def test_hod_department_restrictions(
    client: TestClient, admin_client: TestClient
) -> None:
    data = _seed_institution(admin_client)
    hod_headers = login_headers(client, "hod.cse@college.edu", "HodPassword123!")

    # Faculty list scoped to CSE only
    fac_list = client.get("/api/faculty", headers=hod_headers)
    assert fac_list.status_code == 200
    assert {f["employee_id"] for f in fac_list.json()} == {"CSE001", "CSE002"}

    # Cannot query another department or view ECE faculty
    assert client.get("/api/faculty?department=ECE", headers=hod_headers).status_code == 403
    assert (
        client.get(f"/api/faculty/{data['ece_fac']['id']}", headers=hod_headers).status_code
        == 403
    )
    assert (
        client.get(f"/api/faculty/{data['cse_fac_1']['id']}", headers=hod_headers).status_code
        == 200
    )

    # FDP list & dashboard scoped to CSE only
    fdp_list = client.get("/api/fdps", headers=hod_headers)
    assert fdp_list.status_code == 200
    assert len(fdp_list.json()) == 2

    assert (
        client.get(f"/api/fdps/{data['ece_fdp']['id']}", headers=hod_headers).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/fdps/faculty/{data['ece_fac']['id']}", headers=hod_headers
        ).status_code
        == 403
    )

    dash = client.get("/api/dashboard", headers=hod_headers).json()
    assert dash["total_faculty"] == 2
    assert dash["total_fdp_count"] == 2
    assert dash["total_fdp_hours"] == 45.0

    # AI summary allowed for CSE, forbidden for ECE
    assert (
        client.get(
            f"/api/ai-summary/faculty/{data['cse_fac_1']['id']}", headers=hod_headers
        ).status_code
        == 200
    )
    assert (
        client.get(
            f"/api/ai-summary/faculty/{data['ece_fac']['id']}", headers=hod_headers
        ).status_code
        == 403
    )

    # HOD cannot create users or mutate faculty/FDP records
    assert client.get("/api/users", headers=hod_headers).status_code == 403
    assert (
        client.post(
            "/api/faculty",
            headers=hod_headers,
            json={
                "faculty_name": "X",
                "employee_id": "X1",
                "department": "CSE",
                "designation": "Prof",
                "email": "x@college.edu",
            },
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/fdps/{data['cse_fdp_1']['id']}", headers=hod_headers
        ).status_code
        == 403
    )


def test_faculty_ownership_restrictions(
    client: TestClient, admin_client: TestClient
) -> None:
    data = _seed_institution(admin_client)
    fac_headers = login_headers(client, "priya.cse@college.edu", "FacPassword123!")

    # Sees only own faculty record
    fac_list = client.get("/api/faculty", headers=fac_headers)
    assert fac_list.status_code == 200
    assert [f["id"] for f in fac_list.json()] == [data["cse_fac_1"]["id"]]

    assert (
        client.get(f"/api/faculty/{data['cse_fac_1']['id']}", headers=fac_headers).status_code
        == 200
    )
    assert (
        client.get(f"/api/faculty/{data['cse_fac_2']['id']}", headers=fac_headers).status_code
        == 403
    )

    # Sees only own FDP records
    fdps = client.get("/api/fdps", headers=fac_headers)
    assert fdps.status_code == 200
    assert [r["id"] for r in fdps.json()] == [data["cse_fdp_1"]["id"]]

    assert (
        client.get(
            f"/api/fdps?faculty_id={data['cse_fac_2']['id']}", headers=fac_headers
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/fdps/faculty/{data['cse_fac_2']['id']}", headers=fac_headers
        ).status_code
        == 403
    )
    assert (
        client.get(f"/api/fdps/{data['cse_fdp_2']['id']}", headers=fac_headers).status_code
        == 403
    )

    # Dashboard & AI summary scoped strictly to own record
    dash = client.get("/api/dashboard", headers=fac_headers).json()
    assert dash["total_faculty"] == 1
    assert dash["total_fdp_count"] == 1
    assert dash["total_fdp_hours"] == 30.0

    assert (
        client.get(
            f"/api/ai-summary/faculty/{data['cse_fac_1']['id']}", headers=fac_headers
        ).status_code
        == 200
    )
    assert (
        client.get(
            f"/api/ai-summary/faculty/{data['cse_fac_2']['id']}", headers=fac_headers
        ).status_code
        == 403
    )

    # Cannot mutate faculty, FDPs, or users
    assert (
        client.post(
            "/api/faculty",
            headers=fac_headers,
            json={
                "faculty_name": "Unauthorized",
                "employee_id": "UNAUTH01",
                "department": "CSE",
                "designation": "Prof",
                "email": "unauth@college.edu",
            },
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/api/faculty/{data['cse_fac_1']['id']}",
            headers=fac_headers,
            json={"designation": "Dean"},
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/faculty/{data['cse_fac_1']['id']}",
            headers=fac_headers,
        ).status_code
        == 403
    )
    # Faculty cannot mutate other faculty's FDPs or inject another faculty_id on POST
    assert (
        client.post(
            "/api/fdps",
            headers=fac_headers,
            json={
                "faculty_id": data["cse_fac_2"]["id"],
                "program_name": "Injected FDP",
                "category": "FDP",
                "duration_hours": 10,
                "start_date": "2025-01-01",
                "end_date": "2025-01-02",
                "year": 2025,
                "organizer": "AICTE",
            },
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/api/fdps/{data['cse_fdp_2']['id']}",
            headers=fac_headers,
            json={"duration_hours": 99},
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/fdps/{data['cse_fdp_2']['id']}",
            headers=fac_headers,
        ).status_code
        == 403
    )
    assert client.get("/api/users", headers=fac_headers).status_code == 403
    assert (
        client.post(
            f"/api/users/{data['fac_user']['id']}/approve",
            headers=fac_headers,
        ).status_code
        == 403
    )


def test_bootstrap_admin_from_env_runs_once(
    monkeypatch, db_session_factory: sessionmaker
) -> None:
    monkeypatch.setenv("INITIAL_ADMIN_EMAIL", "root.admin@college.edu")
    monkeypatch.setenv("INITIAL_ADMIN_PASSWORD", "BootstrapPass123!")
    monkeypatch.setenv("INITIAL_ADMIN_NAME", "Root Admin")
    get_settings.cache_clear()

    db = db_session_factory()
    try:
        assert bootstrap_admin_from_env(db) is True
        assert bootstrap_admin_from_env(db) is False
        admin = db.query(User).filter(User.email == "root.admin@college.edu").first()
        assert admin is not None
        assert admin.role == UserRole.ADMIN.value
    finally:
        db.close()
        get_settings.cache_clear()


def test_login_role_mismatch_rejected_by_backend(
    client: TestClient, admin_client: TestClient
) -> None:
    data = _seed_institution(admin_client)

    # Faculty attempting Admin login -> 403 with exact message and no token
    fac_as_admin = client.post(
        "/api/auth/login",
        json={
            "email": "priya.cse@college.edu",
            "password": "FacPassword123!",
            "expected_role": "ADMIN",
        },
    )
    assert fac_as_admin.status_code == 403
    assert (
        fac_as_admin.json()["detail"]
        == "This account is not registered as Admin. Please select Faculty."
    )
    assert "access_token" not in fac_as_admin.json()

    # Admin attempting Faculty login -> 403 with exact message and no token
    admin_as_fac = client.post(
        "/api/auth/login",
        json={
            "email": "admin@college.edu",
            "password": "AdminPass123!",
            "expected_role": "FACULTY",
        },
    )
    assert admin_as_fac.status_code == 403
    assert (
        admin_as_fac.json()["detail"]
        == "This account is not registered as Faculty. Please select Admin."
    )
    assert "access_token" not in admin_as_fac.json()

    # Matching expected_role succeeds
    admin_ok = client.post(
        "/api/auth/login",
        json={
            "email": "admin@college.edu",
            "password": "AdminPass123!",
            "expected_role": "ADMIN",
        },
    )
    assert admin_ok.status_code == 200
    assert admin_ok.json()["user"]["role"] == "ADMIN"

    fac_ok = client.post(
        "/api/auth/login",
        json={
            "email": "priya.cse@college.edu",
            "password": "FacPassword123!",
            "expected_role": "FACULTY",
        },
    )
    assert fac_ok.status_code == 200
    assert fac_ok.json()["user"]["role"] == "FACULTY"
    assert fac_ok.json()["user"]["faculty_id"] == data["cse_fac_1"]["id"]


def test_faculty_self_registration_and_admin_approval_flow(
    client: TestClient, admin_client: TestClient
) -> None:
    fac_1 = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Dr. Sneha Verma",
            "employee_id": "FAC701",
            "department": "CSE",
            "designation": "Associate Professor",
            "email": "sneha.verma@college.edu",
        },
    ).json()
    fac_2 = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Prof. Kiran Rao",
            "employee_id": "FAC702",
            "department": "ECE",
            "designation": "Assistant Professor",
            "email": "kiran.rao@college.edu",
        },
    ).json()

    # Role injection or mismatched password rejected
    assert (
        client.post(
            "/api/auth/register-faculty",
            json={
                "full_name": "Dr. Sneha Verma",
                "employee_id": "FAC701",
                "email": "sneha.personal@gmail.com",
                "password": "FacultyPass123!",
                "confirm_password": "FacultyPass123!",
                "role": "ADMIN",
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/auth/register-faculty",
            json={
                "full_name": "Dr. Sneha Verma",
                "employee_id": "FAC701",
                "email": "sneha.personal@gmail.com",
                "password": "FacultyPass123!",
                "confirm_password": "MismatchPass123!",
            },
        ).status_code
        == 422
    )

    # Nonexistent employee_id rejected
    assert (
        client.post(
            "/api/auth/register-faculty",
            json={
                "full_name": "Unknown Person",
                "employee_id": "UNKNOWN99",
                "email": "unknown@gmail.com",
                "password": "FacultyPass123!",
                "confirm_password": "FacultyPass123!",
            },
        ).status_code
        == 404
    )

    # Valid registration with personal Gmail address -> PENDING
    reg1 = client.post(
        "/api/auth/register-faculty",
        json={
            "full_name": "Dr. Sneha Verma",
            "employee_id": "fac701",
            "email": "sneha.personal@gmail.com",
            "password": "FacultyPass123!",
            "confirm_password": "FacultyPass123!",
        },
    )
    assert reg1.status_code == 201
    reg1_data = reg1.json()
    assert reg1_data["approval_status"] == "PENDING"
    assert reg1_data["department"] == "CSE"

    # Duplicate email and duplicate faculty profile rejected
    assert (
        client.post(
            "/api/auth/register-faculty",
            json={
                "full_name": "Prof. Kiran Rao",
                "employee_id": "FAC702",
                "email": "sneha.personal@gmail.com",
                "password": "FacultyPass123!",
                "confirm_password": "FacultyPass123!",
            },
        ).status_code
        == 409
    )
    assert (
        client.post(
            "/api/auth/register-faculty",
            json={
                "full_name": "Dr. Sneha Duplicate",
                "employee_id": "FAC701",
                "email": "sneha.second@yahoo.com",
                "password": "FacultyPass123!",
                "confirm_password": "FacultyPass123!",
            },
        ).status_code
        == 409
    )

    # Pending account cannot sign in yet
    pending_login = client.post(
        "/api/auth/login",
        json={
            "email": "sneha.personal@gmail.com",
            "password": "FacultyPass123!",
            "expected_role": "FACULTY",
        },
    )
    assert pending_login.status_code == 403
    assert "pending Administrator approval" in pending_login.json()["detail"]

    # Second registration for fac_2, which Admin rejects
    reg2 = client.post(
        "/api/auth/register-faculty",
        json={
            "full_name": "Prof. Kiran Rao",
            "employee_id": "FAC702",
            "email": "kiran.personal@outlook.com",
            "password": "FacultyPass123!",
            "confirm_password": "FacultyPass123!",
        },
    ).json()

    pending_list = admin_client.get("/api/users?approval_status=PENDING").json()
    assert len(pending_list) == 2

    rej = admin_client.post(f"/api/users/{reg2['id']}/reject")
    assert rej.status_code == 200
    assert rej.json()["approval_status"] == "REJECTED"
    assert (
        client.post(
            "/api/auth/login",
            json={
                "email": "kiran.personal@outlook.com",
                "password": "FacultyPass123!",
                "expected_role": "FACULTY",
            },
        ).status_code
        == 403
    )

    # Admin approves fac_1 -> faculty can log in and access only own profile
    app_resp = admin_client.post(f"/api/users/{reg1_data['id']}/approve")
    assert app_resp.status_code == 200
    assert app_resp.json()["approval_status"] == "APPROVED"
    assert app_resp.json()["is_active"] is True

    fac_headers = login_headers(
        client, "sneha.personal@gmail.com", "FacultyPass123!"
    )
    assert client.get(f"/api/faculty/{fac_1['id']}", headers=fac_headers).status_code == 200
    assert client.get(f"/api/faculty/{fac_2['id']}", headers=fac_headers).status_code == 403
    assert client.get("/api/users", headers=fac_headers).status_code == 403
