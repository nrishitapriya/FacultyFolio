from fastapi.testclient import TestClient


def _sample_faculty(
    employee_id: str = "FAC001",
    faculty_name: str = "Dr. Ananya Rao",
    department: str = "Computer Science",
    designation: str = "Associate Professor",
    email: str = "ananya.rao@college.edu",
) -> dict:
    return {
        "faculty_name": faculty_name,
        "employee_id": employee_id,
        "department": department,
        "designation": designation,
        "email": email,
    }


def test_create_and_list_faculty(admin_client: TestClient) -> None:
    response = admin_client.post("/api/faculty", json=_sample_faculty())
    assert response.status_code == 201
    created = response.json()
    assert created["id"] == 1
    assert created["employee_id"] == "FAC001"

    list_resp = admin_client.get("/api/faculty")
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1


def test_prevent_duplicate_employee_id(admin_client: TestClient) -> None:
    first = admin_client.post("/api/faculty", json=_sample_faculty(employee_id="EMP100"))
    assert first.status_code == 201

    duplicate = admin_client.post(
        "/api/faculty",
        json=_sample_faculty(employee_id="emp100", email="other@college.edu"),
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error_code"] == "CONFLICT"


def test_faculty_validation_rejects_invalid_fields(admin_client: TestClient) -> None:
    bad_payload = {
        "faculty_name": "   ",
        "employee_id": "",
        "department": "ECE",
        "designation": "Professor",
        "email": "not-an-email",
    }
    resp = admin_client.post("/api/faculty", json=bad_payload)
    assert resp.status_code == 422
    assert resp.json()["error_code"] == "REQUEST_VALIDATION_ERROR"


def test_get_update_delete_faculty_and_cascade(admin_client: TestClient) -> None:
    f1 = admin_client.post("/api/faculty", json=_sample_faculty(employee_id="EMP201")).json()
    f2 = admin_client.post(
        "/api/faculty",
        json=_sample_faculty(
            employee_id="EMP202",
            faculty_name="Prof. Vikram Mehta",
            email="vikram.mehta@college.edu",
        ),
    ).json()

    fdp_resp = admin_client.post(
        "/api/fdps",
        json={
            "faculty_id": f1["id"],
            "program_name": "Generative AI Workshop",
            "category": "Workshop",
            "duration_hours": 16,
            "start_date": "2025-02-10",
            "end_date": "2025-02-12",
            "year": 2025,
            "organizer": "AICTE",
        },
    )
    assert fdp_resp.status_code == 201

    detail = admin_client.get(f"/api/faculty/{f1['id']}")
    assert detail.status_code == 200
    detail_data = detail.json()
    assert detail_data["total_fdp_count"] == 1
    assert detail_data["total_fdp_hours"] == 16.0
    assert len(detail_data["fdp_records"]) == 1

    upd = admin_client.put(
        f"/api/faculty/{f1['id']}",
        json={"designation": "Professor", "department": "AI & Data Science"},
    )
    assert upd.status_code == 200
    assert upd.json()["designation"] == "Professor"
    assert upd.json()["department"] == "AI & Data Science"

    null_upd = admin_client.put(
        f"/api/faculty/{f1['id']}",
        json={"faculty_name": None},
    )
    assert null_upd.status_code == 422
    assert null_upd.json()["error_code"] == "VALIDATION_ERROR"

    conflict_upd = admin_client.put(
        f"/api/faculty/{f1['id']}",
        json={"employee_id": f2["employee_id"]},
    )
    assert conflict_upd.status_code == 409

    del_resp = admin_client.delete(f"/api/faculty/{f1['id']}")
    assert del_resp.status_code == 200
    assert admin_client.get(f"/api/faculty/{f1['id']}").status_code == 404
    assert admin_client.get("/api/fdps").json() == []
