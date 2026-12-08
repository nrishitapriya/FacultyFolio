from fastapi.testclient import TestClient


def _create_faculty(admin_client: TestClient, employee_id: str = "FAC500") -> dict:
    resp = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Dr. Kavita Nair",
            "employee_id": employee_id,
            "department": "Information Technology",
            "designation": "Assistant Professor",
            "email": f"{employee_id.lower()}@college.edu",
        },
    )
    assert resp.status_code == 201
    return resp.json()


def test_fdp_crud_and_faculty_filter(admin_client: TestClient) -> None:
    faculty = _create_faculty(admin_client, "FAC501")

    fdp_payload = {
        "faculty_id": faculty["id"],
        "program_name": "Cloud Native Systems FDP",
        "category": "FDP",
        "duration_hours": 30,
        "start_date": "2024-06-03",
        "end_date": "2024-06-07",
        "year": 2024,
        "organizer": "NPTEL",
    }
    created_resp = admin_client.post("/api/fdps", json=fdp_payload)
    assert created_resp.status_code == 201
    created = created_resp.json()
    assert created["faculty_name"] == "Dr. Kavita Nair"
    assert created["duration_hours"] == 30.0

    all_resp = admin_client.get("/api/fdps")
    assert all_resp.status_code == 200
    assert len(all_resp.json()) == 1

    by_faculty = admin_client.get(f"/api/fdps/faculty/{faculty['id']}")
    assert by_faculty.status_code == 200
    assert len(by_faculty.json()) == 1

    upd = admin_client.put(
        f"/api/fdps/{created['id']}",
        json={"duration_hours": 36, "category": "Short Term Course"},
    )
    assert upd.status_code == 200
    assert upd.json()["duration_hours"] == 36.0
    assert upd.json()["category"] == "Short Term Course"

    del_resp = admin_client.delete(f"/api/fdps/{created['id']}")
    assert del_resp.status_code == 200
    assert admin_client.get(f"/api/fdps/{created['id']}").status_code == 404


def test_fdp_foreign_key_and_duration_validation(admin_client: TestClient) -> None:
    missing_fk = admin_client.post(
        "/api/fdps",
        json={
            "faculty_id": 9999,
            "program_name": "Invalid FK Program",
            "category": "Workshop",
            "duration_hours": 10,
            "start_date": "2025-01-10",
            "end_date": "2025-01-11",
            "year": 2025,
            "organizer": "IEEE",
        },
    )
    assert missing_fk.status_code == 404
    assert missing_fk.json()["error_code"] == "NOT_FOUND"

    assert admin_client.get("/api/fdps/faculty/9999").status_code == 404

    faculty = _create_faculty(admin_client, "FAC502")

    bad_duration = admin_client.post(
        "/api/fdps",
        json={
            "faculty_id": faculty["id"],
            "program_name": "Zero Hours Program",
            "category": "Seminar",
            "duration_hours": 0,
            "start_date": "2025-01-10",
            "end_date": "2025-01-10",
            "year": 2025,
            "organizer": "ACM",
        },
    )
    assert bad_duration.status_code == 422

    bad_dates = admin_client.post(
        "/api/fdps",
        json={
            "faculty_id": faculty["id"],
            "program_name": "Inverted Dates Program",
            "category": "Workshop",
            "duration_hours": 12,
            "start_date": "2025-05-10",
            "end_date": "2025-05-05",
            "year": 2025,
            "organizer": "AICTE",
        },
    )
    assert bad_dates.status_code == 422

    valid = admin_client.post(
        "/api/fdps",
        json={
            "faculty_id": faculty["id"],
            "program_name": "Valid Program",
            "category": "Workshop",
            "duration_hours": 12,
            "start_date": "2025-05-10",
            "end_date": "2025-05-12",
            "year": 2025,
            "organizer": "AICTE",
        },
    ).json()
    bad_update = admin_client.put(
        f"/api/fdps/{valid['id']}",
        json={"end_date": "2025-05-01"},
    )
    assert bad_update.status_code == 422
    assert bad_update.json()["error_code"] == "VALIDATION_ERROR"

    null_update = admin_client.put(
        f"/api/fdps/{valid['id']}",
        json={"duration_hours": None},
    )
    assert null_update.status_code == 422
    assert null_update.json()["error_code"] == "VALIDATION_ERROR"
