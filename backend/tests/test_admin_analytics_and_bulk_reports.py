from datetime import date
from io import BytesIO
import zipfile
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from tests.conftest import login_headers


def _seed_20_faculty(admin_client: TestClient) -> list[dict]:
    depts = ["CSE", "ECE", "EEE", "MECH"]
    created = []
    for idx in range(1, 21):
        dept = depts[(idx - 1) % len(depts)]
        res = admin_client.post(
            "/api/faculty",
            json={
                "faculty_name": f"Dr. Faculty {idx:02d}",
                "employee_id": f"FAC{100 + idx}",
                "department": dept,
                "designation": "Associate Professor" if idx % 2 == 0 else "Assistant Professor",
                "email": f"fac{idx:02d}@college.edu",
            },
        )
        assert res.status_code == 201, res.text
        created.append(res.json())
    return created


def test_performance_analytics_rules_and_combined_filters(
    client: TestClient, admin_client: TestClient
) -> None:
    fac_1 = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Dr. Anita Sharma",
            "employee_id": "CSE01",
            "department": "CSE",
            "designation": "Professor",
            "email": "anita@college.edu",
        },
    ).json()
    fac_2 = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Prof. Rohan Verma",
            "employee_id": "ECE01",
            "department": "ECE",
            "designation": "Assistant Professor",
            "email": "rohan@college.edu",
        },
    ).json()

    # Approved FDPs + 1 Pending FDP (must NOT be counted in completed KPIs)
    assert (
        admin_client.post(
            "/api/fdps",
            json={
                "faculty_id": fac_1["id"],
                "program_name": "AI & GenAI Workshop",
                "category": "Workshop",
                "duration_hours": 18.0,
                "start_date": "2025-07-10",
                "end_date": "2025-07-12",
                "year": 2025,
                "organizer": "IIT Bombay",
            },
        ).status_code
        == 201
    )
    assert (
        admin_client.post(
            "/api/fdps",
            json={
                "faculty_id": fac_1["id"],
                "program_name": "Cloud Architecture Seminar",
                "category": "Seminar",
                "duration_hours": 12.0,
                "start_date": "2024-09-15",
                "end_date": "2024-09-16",
                "year": 2024,
                "organizer": "NIT Warangal",
            },
        ).status_code
        == 201
    )
    assert (
        admin_client.post(
            "/api/fdps",
            json={
                "faculty_id": fac_2["id"],
                "program_name": "VLSI Certification Bootcamp",
                "category": "Certification",
                "duration_hours": 24.0,
                "start_date": "2025-08-05",
                "end_date": "2025-08-08",
                "year": 2025,
                "organizer": "NPTEL",
            },
        ).status_code
        == 201
    )

    # Register & approve Faculty 1, then verify Faculty FDP auto-approval & REJECTED exclusion
    reg = client.post(
        "/api/auth/register-faculty",
        json={
            "full_name": "Dr. Anita Sharma",
            "employee_id": "CSE01",
            "email": "anita.personal@gmail.com",
            "password": "AnitaPassword123!",
            "confirm_password": "AnitaPassword123!",
        },
    )
    assert reg.status_code == 201
    reg_id = reg.json()["id"]
    admin_client.post(f"/api/users/{reg_id}/approve")
    fac1_headers = login_headers(client, "anita.personal@gmail.com", "AnitaPassword123!")

    # Faculty-submitted FDP is immediately APPROVED (no Admin approval gate)
    draft_resp = client.post(
        "/api/fdps",
        headers=fac1_headers,
        json={
            "faculty_id": fac_1["id"],
            "program_name": "Unapproved Draft Program",
            "category": "FDP",
            "duration_hours": 99.0,
            "start_date": "2025-09-01",
            "end_date": "2025-09-05",
            "year": 2025,
            "organizer": "Self",
        },
    )
    assert draft_resp.status_code == 201
    assert draft_resp.json()["approval_status"] == "APPROVED"
    # If Admin explicitly rejects an invalid entry, analytics exclude it
    assert (
        admin_client.post(f"/api/fdps/{draft_resp.json()['id']}/reject").status_code
        == 200
    )

    # Duplicate AcademicActivity matching exact title & start_date of fac_1's Workshop -> must NOT double-count
    assert (
        client.post(
            "/api/activities",
            headers=fac1_headers,
            json={
                "activity_type": "WORKSHOP",
                "title": "AI & GenAI Workshop",
                "organization": "IIT Bombay",
                "activity_date": "2025-07-10",
                "year": 2025,
                "duration_hours": 18.0,
            },
        ).status_code
        == 201
    )

    # College-wide analytics (excludes REJECTED FDP and avoids double-counting duplicate Workshop)
    analytics = admin_client.get("/api/analytics/performance").json()
    assert analytics["total_faculty"] == 2
    assert analytics["total_approved_fdps"] == 3
    assert analytics["total_training_hours"] == 54.0
    assert analytics["total_departments"] == 2
    assert analytics["total_faculty_participation"] == 2

    anita_row = next(r for r in analytics["faculty_overview"] if r["employee_id"] == "CSE01")
    assert anita_row["total_fdps"] == 2
    assert anita_row["total_training_hours"] == 30.0
    assert anita_row["workshops"] == 1  # Not 2!
    assert anita_row["pending_fdps"] == 0

    # Combined Department + Custom Date Range filter
    filtered = admin_client.get(
        "/api/analytics/performance",
        params={
            "department": "CSE",
            "period_type": "custom",
            "start_date": "2025-01-01",
            "end_date": "2025-12-31",
        },
    ).json()
    assert filtered["total_faculty"] == 1
    assert filtered["total_approved_fdps"] == 1
    assert filtered["total_training_hours"] == 18.0

    # Academic Year filter (configured Month=6 -> AY 2025-2026 starts 2025-06-01)
    ay_filtered = admin_client.get(
        "/api/analytics/performance",
        params={"period_type": "academic_year", "year": 2025},
    ).json()
    assert ay_filtered["total_approved_fdps"] == 2
    assert ay_filtered["total_training_hours"] == 42.0
    assert "2025-2026" in ay_filtered["resolved_period"]["period_label"]

    # Security: Faculty cannot access college-wide analytics
    assert client.get("/api/analytics/performance", headers=fac1_headers).status_code == 403


def test_bulk_20_faculty_individual_reports_zip_and_consolidated_exports(
    client: TestClient, admin_client: TestClient
) -> None:
    faculty_list = _seed_20_faculty(admin_client)
    assert len(faculty_list) == 20

    # Add FDPs for the first 3 faculty; leave remaining 17 empty to verify zero-record handling
    for fac in faculty_list[:3]:
        assert (
            admin_client.post(
                "/api/fdps",
                json={
                    "faculty_id": fac["id"],
                    "program_name": f"Research Excellence for {fac['employee_id']}",
                    "category": "FDP",
                    "duration_hours": 15.0,
                    "start_date": "2025-07-01",
                    "end_date": "2025-07-03",
                    "year": 2025,
                    "organizer": "AICTE",
                },
            ).status_code
            == 201
        )

    # 1. Single individual preview, PDF, and Excel (including empty-record faculty #20)
    empty_preview = admin_client.get(f"/api/reports/individual/{faculty_list[19]['id']}/preview")
    assert empty_preview.status_code == 200
    assert empty_preview.json()["empty_period_message"] == "No FDP Records Available for the Selected Period."

    single_pdf = admin_client.get(f"/api/reports/faculty/{faculty_list[0]['id']}/pdf")
    assert single_pdf.status_code == 200
    assert single_pdf.content.startswith(b"%PDF")

    single_xlsx = admin_client.get(f"/api/reports/faculty/{faculty_list[0]['id']}/excel")
    assert single_xlsx.status_code == 200
    wb_ind = load_workbook(BytesIO(single_xlsx.content))
    assert "Summary" in wb_ind.sheetnames
    assert "FDP Records" in wb_ind.sheetnames

    # 2. Bulk individual reports for 5 selected faculty (separate PDF + Excel + ZIP)
    bulk_5 = admin_client.post(
        "/api/reports/bulk-individual",
        json={
            "scope": "selected",
            "faculty_ids": [f["id"] for f in faculty_list[:5]],
            "period_type": "all",
            "include_pdf": True,
            "include_excel": True,
        },
    )
    assert bulk_5.status_code == 200, bulk_5.text
    b5 = bulk_5.json()
    assert b5["total_selected"] == 5
    assert b5["success_count"] == 5
    assert b5["failed_count"] == 0
    assert b5["zip_report_id"] is not None

    zip5_resp = admin_client.get(f"/api/reports/{b5['zip_report_id']}/download")
    assert zip5_resp.status_code == 200
    with zipfile.ZipFile(BytesIO(zip5_resp.content)) as zf:
        names = zf.namelist()
        assert len(names) == 10  # 5 PDFs + 5 Excels
        assert sum(1 for n in names if n.endswith(".pdf")) == 5
        assert sum(1 for n in names if n.endswith(".xlsx")) == 5

    # 3. College-wide Bulk Individual Reports for ALL 20 faculty members
    bulk_20 = admin_client.post(
        "/api/reports/bulk-individual",
        json={
            "scope": "all",
            "period_type": "calendar_year",
            "year": 2025,
            "include_pdf": True,
            "include_excel": True,
        },
    )
    assert bulk_20.status_code == 200, bulk_20.text
    b20 = bulk_20.json()
    assert b20["total_selected"] == 20
    assert b20["success_count"] == 20
    assert len(b20["items"]) == 20
    assert b20["zip_report_id"] is not None

    zip20_resp = admin_client.get(f"/api/reports/{b20['zip_report_id']}/download")
    assert zip20_resp.status_code == 200
    with zipfile.ZipFile(BytesIO(zip20_resp.content)) as zf20:
        names20 = zf20.namelist()
        assert len(names20) == 40  # 20 distinct PDFs + 20 distinct Excels
        assert len(set(names20)) == 40
        pdf_names = [n for n in names20 if n.endswith(".pdf")]
        assert len(pdf_names) == 20
        assert all(zf20.read(pdf_names[0]).startswith(b"%PDF") for _ in [0])

    # Individual PDF download inside bulk batch works via stored report_id
    first_pdf_id = b20["items"][0]["pdf_report_id"]
    first_pdf_dl = admin_client.get(f"/api/reports/{first_pdf_id}/download")
    assert first_pdf_dl.status_code == 200
    assert first_pdf_dl.content.startswith(b"%PDF")

    # 4. Department-wise Bulk Individual + Consolidated Department & College Reports
    dept_bulk = admin_client.post(
        "/api/reports/bulk-individual",
        json={
            "scope": "department",
            "department": "CSE",
            "period_type": "all",
            "include_pdf": True,
            "include_excel": False,
        },
    )
    assert dept_bulk.status_code == 200
    assert dept_bulk.json()["total_selected"] == 5  # 20 faculty across 4 depts = 5 CSE
    assert all(item["department"] == "CSE" for item in dept_bulk.json()["items"])

    dept_pdf = admin_client.get("/api/reports/consolidated/pdf", params={"department": "CSE"})
    assert dept_pdf.status_code == 200
    assert dept_pdf.content.startswith(b"%PDF")

    college_pdf = admin_client.get("/api/reports/consolidated/pdf")
    assert college_pdf.status_code == 200
    assert college_pdf.content.startswith(b"%PDF")

    college_xlsx = admin_client.get("/api/reports/consolidated/excel")
    assert college_xlsx.status_code == 200
    wb_college = load_workbook(BytesIO(college_xlsx.content))
    for expected_sheet in [
        "Summary",
        "Faculty Details",
        "FDP Records",
        "Department Analysis",
        "Year-wise Analysis",
        "Category Analysis",
    ]:
        assert expected_sheet in wb_college.sheetnames

    # 5. History listing & Institutional Settings
    history = admin_client.get("/api/reports/history", params={"report_type": "BULK_ZIP"}).json()
    assert len(history) >= 3

    upd_settings = admin_client.put(
        "/api/settings/institution",
        json={
            "institution_name": "Sunrise Institute of Technology",
            "academic_year_start_month": 7,
            "enable_financial_year": False,
        },
    )
    assert upd_settings.status_code == 200
    assert upd_settings.json()["institution_name"] == "Sunrise Institute of Technology"

    # Financial year rejected when disabled in settings
    assert (
        admin_client.get(
            "/api/analytics/performance", params={"period_type": "financial_year"}
        ).status_code
        == 422
    )

    # 6. Security: Faculty user blocked from bulk, consolidated, and other-faculty stored report downloads
    admin_client.post(
        "/api/users",
        json={
            "full_name": faculty_list[0]["faculty_name"],
            "email": faculty_list[0]["email"],
            "password": "FacultyPass123!",
            "role": "FACULTY",
            "faculty_id": faculty_list[0]["id"],
        },
    )
    fac_headers = login_headers(client, faculty_list[0]["email"], "FacultyPass123!")

    assert (
        client.post(
            "/api/reports/bulk-individual",
            headers=fac_headers,
            json={"scope": "all"},
        ).status_code
        == 403
    )
    assert (
        client.get("/api/reports/consolidated/pdf", headers=fac_headers).status_code
        == 403
    )
    other_pdf_id = b20["items"][1]["pdf_report_id"]
    assert (
        client.get(f"/api/reports/{other_pdf_id}/download", headers=fac_headers).status_code
        == 403
    )


def test_stepwise_bulk_progress_logo_and_retry_workflow(
    client: TestClient, admin_client: TestClient
) -> None:
    fac = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Dr. Meenakshi Sundaram",
            "employee_id": "IT201",
            "department": "IT",
            "designation": "Professor",
            "email": "meenakshi@college.edu",
        },
    ).json()

    # Stepwise bulk prepare -> item -> finalize-zip (mirrors UI progress flow)
    prep = admin_client.post(
        "/api/reports/bulk-individual/prepare",
        json={
            "scope": "selected",
            "faculty_ids": [fac["id"]],
            "period_type": "all",
            "include_pdf": True,
            "include_excel": True,
        },
    )
    assert prep.status_code == 200
    prep_data = prep.json()
    batch_id = prep_data["batch_id"]
    assert prep_data["total_selected"] == 1

    step = admin_client.post(
        f"/api/reports/bulk-individual/{batch_id}/faculty/{fac['id']}",
        params={"period_type": "all", "include_pdf": True, "include_excel": True},
    )
    assert step.status_code == 200
    step_data = step.json()
    assert step_data["status"] == "COMPLETED"

    fin = admin_client.post(
        "/api/reports/bulk-individual/finalize-zip",
        json={
            "batch_id": batch_id,
            "scope": "selected",
            "period_label": prep_data["period_label"],
            "report_ids": [step_data["pdf_report_id"], step_data["excel_report_id"]],
            "include_excel": True,
        },
    )
    assert fin.status_code == 200
    assert fin.json()["zip_report_id"] is not None

    # Upload institution PNG logo -> verify streamed & embedded cleanly into PDF
    minimal_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    # Create valid 1x1 PNG using Pillow so ReportLab Image() can parse dimensions cleanly
    from PIL import Image as PILImage

    buf = BytesIO()
    PILImage.new("RGB", (8, 8), color=(3, 105, 161)).save(buf, format="PNG")
    valid_png = buf.getvalue()

    logo_up = admin_client.post(
        "/api/settings/institution/logo",
        files={"file": ("crest.png", valid_png, "image/png")},
    )
    assert logo_up.status_code == 200
    assert logo_up.json()["has_logo"] is True

    logo_get = admin_client.get("/api/settings/institution/logo")
    assert logo_get.status_code == 200
    assert logo_get.content.startswith(b"\x89PNG")

    pdf_with_logo = admin_client.get(f"/api/reports/faculty/{fac['id']}/pdf")
    assert pdf_with_logo.status_code == 200
    assert pdf_with_logo.content.startswith(b"%PDF")

    logo_del = admin_client.delete("/api/settings/institution/logo")
    assert logo_del.status_code == 200
    assert logo_del.json()["has_logo"] is False

    # Retry report workflow
    retry_resp = admin_client.post(f"/api/reports/{step_data['pdf_report_id']}/retry")
    assert retry_resp.status_code == 200
    assert retry_resp.json()["generation_status"] == "COMPLETED"


def _extract_pdf_text(pdf_bytes: bytes) -> str:
    """Decode ReportLab ASCII85+FlateDecode PDF streams into plain text for assertions."""
    import base64
    import re
    import zlib

    chunks: list[str] = []
    for match in re.finditer(rb"stream[\r\n]+(.*?)[\r\n]*endstream", pdf_bytes, re.DOTALL):
        raw = match.group(1).strip()
        decoded_stream = raw
        if raw.endswith(b"~>"):
            try:
                decoded_stream = base64.a85decode(raw, adobe=True)
            except Exception:
                try:
                    decoded_stream = base64.a85decode(raw[:-2])
                except Exception:
                    decoded_stream = raw
        try:
            chunks.append(zlib.decompress(decoded_stream).decode("latin-1", errors="ignore"))
        except zlib.error:
            chunks.append(decoded_stream.decode("latin-1", errors="ignore"))
    return "\n".join(chunks)


def test_fifteen_faculty_bulk_vs_consolidated_validation_and_failure_isolation(
    client: TestClient, admin_client: TestClient, monkeypatch
) -> None:
    faculty_list = _seed_20_faculty(admin_client)
    selected_15 = faculty_list[:15]
    selected_15_ids = [f["id"] for f in selected_15]

    # Seed distinct identifiable FDPs for the first 10 of 15; leave 5 with zero records
    for idx, fac in enumerate(selected_15[:10], start=1):
        assert (
            admin_client.post(
                "/api/fdps",
                json={
                    "faculty_id": fac["id"],
                    "program_name": f"Unique_Topic_F{idx:02d}_{fac['employee_id']}",
                    "category": "Workshop" if idx % 2 == 0 else "FDP",
                    "duration_hours": 10.0 + idx,
                    "start_date": "2025-07-05",
                    "end_date": "2025-07-06",
                    "year": 2025,
                    "organizer": "AICTE",
                },
            ).status_code
            == 201
        )

    # 1. Empty faculty selection rejected cleanly on bulk AND consolidated POST endpoints
    assert (
        admin_client.post(
            "/api/reports/bulk-individual",
            json={"scope": "selected", "faculty_ids": []},
        ).status_code
        == 422
    )
    assert (
        admin_client.post(
            "/api/reports/consolidated/pdf",
            json={"scope": "selected", "faculty_ids": []},
        ).status_code
        == 422
    )
    assert (
        admin_client.post(
            "/api/reports/consolidated/excel",
            json={"scope": "selected", "faculty_ids": []},
        ).status_code
        == 422
    )

    # 2. Selecting 15 faculty members -> 15 separate PDFs named *_Individual_Report.pdf in 1 ZIP
    bulk_15 = admin_client.post(
        "/api/reports/bulk-individual",
        json={
            "scope": "selected",
            "faculty_ids": selected_15_ids,
            "period_type": "calendar_year",
            "year": 2025,
            "include_pdf": True,
            "include_excel": False,
        },
    )
    assert bulk_15.status_code == 200, bulk_15.text
    b15 = bulk_15.json()
    assert b15["total_selected"] == 15
    assert b15["success_count"] == 15
    assert b15["failed_count"] == 0
    for item in b15["items"]:
        assert item["pdf_filename"].endswith("_Individual_Report.pdf")

    zip_15 = admin_client.get(f"/api/reports/{b15['zip_report_id']}/download")
    assert zip_15.status_code == 200
    with zipfile.ZipFile(BytesIO(zip_15.content)) as zf:
        znames = zf.namelist()
        assert len(znames) == 15
        assert all(n.endswith("_Individual_Report.pdf") for n in znames)
        # Verify correct record attribution on faculty #1 vs faculty #15 (empty)
        first_pdf_name = next(n for n in znames if selected_15[0]["employee_id"] in n)
        first_text = _extract_pdf_text(zf.read(first_pdf_name))
        assert f"Unique_Topic_F01_{selected_15[0]['employee_id']}" in first_text
        assert f"Unique_Topic_F02_{selected_15[1]['employee_id']}" not in first_text

        empty_pdf_name = next(n for n in znames if selected_15[14]["employee_id"] in n)
        empty_text = _extract_pdf_text(zf.read(empty_pdf_name))
        assert "No FDP Records Available for the Selected Period" in empty_text

    # 3. Consolidated PDF for those exact 15 faculty -> ONE PDF containing all 15 dedicated sections
    cons_pdf = admin_client.post(
        "/api/reports/consolidated/pdf",
        json={
            "scope": "selected",
            "faculty_ids": selected_15_ids,
            "period_type": "calendar_year",
            "year": 2025,
        },
    )
    assert cons_pdf.status_code == 200
    assert cons_pdf.content.startswith(b"%PDF")
    cons_text = _extract_pdf_text(cons_pdf.content)
    for fac in selected_15:
        assert fac["employee_id"] in cons_text
    for idx, fac in enumerate(selected_15[:10], start=1):
        assert f"Unique_Topic_F{idx:02d}_{fac['employee_id']}" in cons_text

    # 4. Consolidated Excel workbook for those 15 faculty -> 6 structured sheets with 15 faculty rows
    cons_xlsx = admin_client.post(
        "/api/reports/consolidated/excel",
        json={
            "scope": "selected",
            "faculty_ids": selected_15_ids,
            "period_type": "calendar_year",
            "year": 2025,
        },
    )
    assert cons_xlsx.status_code == 200
    wb = load_workbook(BytesIO(cons_xlsx.content))
    assert "Faculty Details" in wb.sheetnames
    # Header block rows 1-4 + 15 faculty rows -> max_row == 19
    assert wb["Faculty Details"].max_row == 19

    # 5. Per-faculty failure isolation: failure for faculty #2 does not stop remaining faculty & is reported
    from app.services import report_service

    orig_pdf_rec = report_service._record_individual_pdf
    failing_fac_id = selected_15[1]["id"]

    def flaky_record_pdf(db, faculty_id, actor_user_id, **kwargs):
        if faculty_id == failing_fac_id:
            raise RuntimeError("Simulated PDF render error")
        return orig_pdf_rec(db, faculty_id, actor_user_id, **kwargs)

    monkeypatch.setattr(report_service, "_record_individual_pdf", flaky_record_pdf)
    partial = admin_client.post(
        "/api/reports/bulk-individual",
        json={
            "scope": "selected",
            "faculty_ids": selected_15_ids[:3],
            "include_pdf": True,
            "include_excel": False,
        },
    )
    assert partial.status_code == 200
    pdata = partial.json()
    assert pdata["total_selected"] == 3
    assert pdata["success_count"] == 2
    assert pdata["failed_count"] == 1
    failed_item = next(i for i in pdata["items"] if i["faculty_id"] == failing_fac_id)
    assert failed_item["status"] == "FAILED"
    assert "Simulated PDF render error" in (failed_item["error_message"] or "")

    # 6. Public settings endpoint exposes no private faculty data; Faculty (403) & unauthenticated (401) rejected
    pub = client.get("/api/settings/public")
    assert pub.status_code == 200
    assert "faculty_overview" not in pub.json()

    admin_client.post(
        "/api/users",
        json={
            "full_name": selected_15[0]["faculty_name"],
            "email": selected_15[0]["email"],
            "password": "FacultyPass123!",
            "role": "FACULTY",
            "faculty_id": selected_15[0]["id"],
        },
    )
    fac_headers = login_headers(client, selected_15[0]["email"], "FacultyPass123!")
    assert (
        client.post(
            "/api/reports/consolidated/pdf",
            headers=fac_headers,
            json={"scope": "selected", "faculty_ids": selected_15_ids},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/reports/consolidated/excel",
            headers=fac_headers,
            json={"scope": "selected", "faculty_ids": selected_15_ids},
        ).status_code
        == 403
    )

    saved_auth = client.headers.pop("Authorization", None)
    try:
        assert (
            client.post(
                "/api/reports/consolidated/pdf",
                json={"scope": "selected", "faculty_ids": selected_15_ids},
            ).status_code
            == 401
        )
        assert (
            client.post(
                "/api/reports/bulk-individual",
                json={"scope": "selected", "faculty_ids": selected_15_ids},
            ).status_code
            == 401
        )
    finally:
        if saved_auth:
            client.headers["Authorization"] = saved_auth

