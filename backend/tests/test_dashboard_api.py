from fastapi.testclient import TestClient


def test_dashboard_empty_and_populated_stats(admin_client: TestClient) -> None:
    empty_resp = admin_client.get("/api/dashboard")
    assert empty_resp.status_code == 200
    assert empty_resp.json() == {
        "total_faculty": 0,
        "total_fdp_count": 0,
        "total_fdp_hours": 0.0,
        "pending_fdp_count": 0,
        "approved_fdp_count": 0,
        "rejected_fdp_count": 0,
        "total_activities": 0,
        "total_documents": 0,
        "category_stats": [],
        "year_stats": [],
        "activity_type_stats": [],
    }

    f1 = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Dr. Meera Iyer",
            "employee_id": "EMP901",
            "department": "CSE",
            "designation": "Professor",
            "email": "meera@college.edu",
        },
    ).json()
    f2 = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Prof. Arjun Sen",
            "employee_id": "EMP902",
            "department": "ECE",
            "designation": "Assistant Professor",
            "email": "arjun@college.edu",
        },
    ).json()

    records = [
        {
            "faculty_id": f1["id"],
            "program_name": "Deep Learning Bootcamp",
            "category": "Workshop",
            "duration_hours": 20,
            "start_date": "2024-03-01",
            "end_date": "2024-03-03",
            "year": 2024,
            "organizer": "IIT Madras",
        },
        {
            "faculty_id": f1["id"],
            "program_name": "Outcome Based Education",
            "category": "FDP",
            "duration_hours": 40,
            "start_date": "2025-01-06",
            "end_date": "2025-01-11",
            "year": 2025,
            "organizer": "AICTE",
        },
        {
            "faculty_id": f2["id"],
            "program_name": "VLSI Design Trends",
            "category": "Workshop",
            "duration_hours": 12.5,
            "start_date": "2025-04-14",
            "end_date": "2025-04-15",
            "year": 2025,
            "organizer": "IEEE",
        },
    ]
    for rec in records:
        assert admin_client.post("/api/fdps", json=rec).status_code == 201

    summary_resp = admin_client.get("/api/dashboard")
    assert summary_resp.status_code == 200
    summary = summary_resp.json()
    assert summary["total_faculty"] == 2
    assert summary["total_fdp_count"] == 3
    assert summary["total_fdp_hours"] == 72.5

    assert summary["category_stats"] == [
        {"category": "FDP", "fdp_count": 1, "total_hours": 40.0},
        {"category": "Workshop", "fdp_count": 2, "total_hours": 32.5},
    ]
    assert summary["year_stats"] == [
        {"year": 2024, "fdp_count": 1, "total_hours": 20.0},
        {"year": 2025, "fdp_count": 2, "total_hours": 52.5},
    ]

    assert admin_client.get("/api/dashboard/categories").json() == summary["category_stats"]
    assert admin_client.get("/api/dashboard/years").json() == summary["year_stats"]


def test_health_and_swagger_docs(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/openapi.json").status_code == 200
    assert client.get("/docs").status_code == 200
