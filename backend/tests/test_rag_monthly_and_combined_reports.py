from io import BytesIO
from pathlib import Path
from fastapi.testclient import TestClient
from openpyxl import load_workbook
from reportlab.pdfgen import canvas

from tests.conftest import login_headers
from tests.test_admin_analytics_and_bulk_reports import _extract_pdf_text, _seed_20_faculty


def _make_sample_pdf(text_line: str) -> bytes:
    buf = BytesIO()
    c = canvas.Canvas(buf)
    c.drawString(72, 720, text_line)
    c.showPage()
    c.save()
    return buf.getvalue()


def test_monthly_allocation_and_fdp_custom_date_overlap_filters(
    admin_client: TestClient,
) -> None:
    fac_cse = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Dr. Kavita Nair",
            "employee_id": "CSE801",
            "department": "CSE",
            "designation": "Professor",
            "email": "kavita@college.edu",
        },
    ).json()
    fac_ece = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Prof. Vikram Roy",
            "employee_id": "ECE801",
            "department": "ECE",
            "designation": "Assistant Professor",
            "email": "vikram@college.edu",
        },
    ).json()

    # Multi-month FDP spanning 20 days evenly across March (22..31 = 10d) and April (1..10 = 10d)
    assert (
        admin_client.post(
            "/api/fdps",
            json={
                "faculty_id": fac_cse["id"],
                "program_name": "Spring Cloud Architecture FDP",
                "category": "FDP",
                "duration_hours": 20.0,
                "start_date": "2025-03-22",
                "end_date": "2025-04-10",
                "year": 2025,
                "organizer": "IIT Madras",
                "description": "Cloud native microservices and container orchestration.",
            },
        ).status_code
        == 201
    )
    assert (
        admin_client.post(
            "/api/fdps",
            json={
                "faculty_id": fac_ece["id"],
                "program_name": "Embedded Rust Workshop",
                "category": "Workshop",
                "duration_hours": 12.0,
                "start_date": "2025-08-14",
                "end_date": "2025-08-16",
                "year": 2025,
                "organizer": "IEEE",
            },
        ).status_code
        == 201
    )

    analytics = admin_client.get(
        "/api/analytics/performance", params={"period_type": "calendar_year", "year": 2025}
    ).json()
    months = analytics["month_stats"]
    assert len(months) == 12
    assert [m["month_name"] for m in months] == [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
    ]
    mar = months[2]
    apr = months[3]
    aug = months[7]
    # Count attributed once to start month; 20 hrs split 10d / 10d proportionally
    assert mar["fdp_count"] == 1
    assert mar["training_hours"] == 10.0
    assert apr["fdp_count"] == 0
    assert apr["training_hours"] == 10.0
    assert aug["fdp_count"] == 1
    assert aug["training_hours"] == 12.0
    assert round(sum(m["training_hours"] for m in months), 2) == 32.0

    # Department filter + month breakdown
    cse_only = admin_client.get(
        "/api/analytics/performance",
        params={"department": "CSE", "period_type": "calendar_year", "year": 2025},
    ).json()
    assert cse_only["month_stats"][7]["training_hours"] == 0.0
    assert cse_only["month_stats"][2]["training_hours"] == 10.0

    # FDP Management custom date-range overlap filter
    overlap = admin_client.get(
        "/api/fdps",
        params={"start_date": "2025-04-01", "end_date": "2025-04-30"},
    )
    assert overlap.status_code == 200
    assert len(overlap.json()) == 1
    assert overlap.json()[0]["program_name"] == "Spring Cloud Architecture FDP"

    # Combined department + custom date range
    dept_date = admin_client.get(
        "/api/fdps",
        params={"department": "ECE", "start_date": "2025-04-01", "end_date": "2025-04-30"},
    )
    assert dept_date.status_code == 200
    assert dept_date.json() == []

    # Invalid custom range rejected
    assert (
        admin_client.get(
            "/api/fdps", params={"start_date": "2025-05-10", "end_date": "2025-05-01"}
        ).status_code
        == 422
    )


def test_rag_chromadb_pipeline_pdf_extraction_rbac_and_combined_reports(
    client: TestClient, admin_client: TestClient
) -> None:
    faculty_list = _seed_20_faculty(admin_client)
    fac_1 = faculty_list[0]
    fac_2 = faculty_list[1]

    # Create Faculty user accounts for fac_1 and fac_2
    admin_client.post(
        "/api/users",
        json={
            "full_name": fac_1["faculty_name"],
            "email": fac_1["email"],
            "password": "FacultyOne123!",
            "role": "FACULTY",
            "faculty_id": fac_1["id"],
        },
    )
    admin_client.post(
        "/api/users",
        json={
            "full_name": fac_2["faculty_name"],
            "email": fac_2["email"],
            "password": "FacultyTwo123!",
            "role": "FACULTY",
            "faculty_id": fac_2["id"],
        },
    )

    fdp_1 = admin_client.post(
        "/api/fdps",
        json={
            "faculty_id": fac_1["id"],
            "program_name": "Kubernetes Architecture Mastery",
            "category": "Certification",
            "duration_hours": 16.0,
            "start_date": "2025-06-05",
            "end_date": "2025-06-07",
            "year": 2025,
            "organizer": "CNCF Academy",
            "description": "Hands-on container orchestration, Helm charts, and cluster security.",
        },
    ).json()

    fdp_2 = admin_client.post(
        "/api/fdps",
        json={
            "faculty_id": fac_2["id"],
            "program_name": "Private Quantum Computing Track",
            "category": "Workshop",
            "duration_hours": 14.0,
            "start_date": "2025-09-10",
            "end_date": "2025-09-12",
            "year": 2025,
            "organizer": "NISER",
        },
    ).json()

    # Upload real PDF certificate linked to fdp_1
    cert_pdf = _make_sample_pdf("Verified Certificate in Kubernetes Security 2025")
    up_resp = admin_client.post(
        "/api/documents/upload",
        data={
            "title": "Kubernetes Completion Certificate",
            "document_type": "FDP_CERTIFICATE",
            "faculty_id": str(fac_1["id"]),
            "fdp_record_id": str(fdp_1["id"]),
        },
        files={"file": ("k8s_cert.pdf", cert_pdf, "application/pdf")},
    )
    assert up_resp.status_code == 201, up_resp.text

    # Reindex & verify persistent ChromaDB store status
    reidx = admin_client.post("/api/rag/reindex")
    assert reidx.status_code == 200
    assert reidx.json()["indexed_chunks"] >= 4
    status_resp = admin_client.get("/api/rag/status")
    assert status_resp.status_code == 200
    assert status_resp.json()["collection_name"] == "facultyfolio_rag_v1"

    # Re-indexing again does not duplicate chunks
    count_before = status_resp.json()["indexed_chunks"]
    count_after = admin_client.post("/api/rag/reindex").json()["indexed_chunks"]
    assert count_after == count_before

    # Faculty 1 RAG summary retrieves Faculty 1 records & extracted certificate text, zero Fac 2 leak
    fac1_headers = login_headers(client, fac_1["email"], "FacultyOne123!")
    rag_fac1 = client.post(
        f"/api/rag/faculty/{fac_1['id']}/summary", headers=fac1_headers
    )
    assert rag_fac1.status_code == 200, rag_fac1.text
    r1 = rag_fac1.json()
    assert r1["faculty_id"] == fac_1["id"]
    assert r1["chunk_count_retrieved"] >= 2
    assert all(src["faculty_id"] == fac_1["id"] for src in r1["retrieved_sources"])
    combined_snippets = " ".join(s["snippet"] for s in r1["retrieved_sources"])
    assert "Kubernetes" in combined_snippets
    assert "Quantum Computing" not in combined_snippets

    # Security: Faculty 1 cannot query Faculty 2 RAG summary or Admin college insights
    assert (
        client.post(
            f"/api/rag/faculty/{fac_2['id']}/summary", headers=fac1_headers
        ).status_code
        == 403
    )
    assert client.post("/api/rag/college-insights", headers=fac1_headers).status_code == 403

    # Admin RAG college insights succeeds
    col_rag = admin_client.post("/api/rag/college-insights")
    assert col_rag.status_code == 200, col_rag.text
    assert col_rag.json()["chunk_count_retrieved"] >= 2

    # Delete fdp_2 -> verify stale chunk removed cleanly from vector store
    assert admin_client.delete(f"/api/fdps/{fdp_2['id']}").status_code == 200
    rag_fac2_after = admin_client.post(f"/api/rag/faculty/{fac_2['id']}/summary")
    assert rag_fac2_after.status_code == 200
    assert all(
        src["source_key"] != f"fdp:{fdp_2['id']}"
        for src in rag_fac2_after.json()["retrieved_sources"]
    )

    # Custom 15 selected faculty -> ONE Combined PDF with Certificate Summary & RAG Summary
    selected_15_ids = [f["id"] for f in faculty_list[:15]]
    comb_pdf = admin_client.post(
        "/api/reports/consolidated/pdf",
        json={"scope": "selected", "faculty_ids": selected_15_ids},
    )
    assert comb_pdf.status_code == 200
    assert "FacultyFolio_Selected_Faculty_Combined_Report.pdf" in comb_pdf.headers.get(
        "content-disposition", ""
    )
    from pypdf import PdfReader

    comb_reader = PdfReader(BytesIO(comb_pdf.content))
    comb_text = " ".join(
        " ".join((page.extract_text() or "").split()) for page in comb_reader.pages
    )
    assert "Report Cover" in comb_text
    assert "FDP Programs and Certificate Summary" in comb_text
    assert "Kubernetes Completion Certificate" in comb_text
    assert (
        "RAG AI Performance Summary" in comb_text
        or "RAG Grounded Retrieval Fallback Summary" in comb_text
    )
    assert fac_1["employee_id"] in comb_text
    assert faculty_list[14]["employee_id"] in comb_text

    # Combined Excel with separate worksheets for 5 selected faculty
    comb_xlsx = admin_client.post(
        "/api/reports/combined-excel",
        json={"scope": "selected", "faculty_ids": [f["id"] for f in faculty_list[:5]]},
    )
    assert comb_xlsx.status_code == 200
    assert "FacultyFolio_Selected_Faculty_Combined_Report.xlsx" in comb_xlsx.headers.get(
        "content-disposition", ""
    )
    wb = load_workbook(BytesIO(comb_xlsx.content))
    assert "Summary" in wb.sheetnames
    assert "Month-wise Analysis" in wb.sheetnames
    # 2 summary/month sheets + 5 separate faculty sheets = 7 sheets
    assert len(wb.sheetnames) == 7

    # Verify logo SVG asset exists in frontend/public
    logo_svg = (
        Path(__file__).resolve().parents[2] / "frontend" / "public" / "facultyfolio-logo.svg"
    )
    assert logo_svg.is_file()


def test_groq_model_config_live_grounding_and_honest_fallback(
    admin_client: TestClient, monkeypatch
) -> None:
    from app.core.config import DEFAULT_GROQ_MODEL, Settings, get_settings

    # 1. Default model when GROQ_MODEL env var is omitted/blank
    monkeypatch.delenv("GROQ_MODEL", raising=False)
    default_settings = Settings(_env_file=None)
    assert default_settings.resolved_groq_model == DEFAULT_GROQ_MODEL == "openai/gpt-oss-120b"
    assert default_settings.validate_groq_configuration() == "openai/gpt-oss-120b"

    # Seed faculty + distinctive FDP record
    fac = admin_client.post(
        "/api/faculty",
        json={
            "faculty_name": "Dr.Aravind Rao",
            "employee_id": "AIML707",
            "department": "CSE",
            "designation": "Professor",
            "email": "aravind707@college.edu",
        },
    ).json()
    admin_client.post(
        "/api/fdps",
        json={
            "faculty_id": fac["id"],
            "program_name": "Edge TinyML Hardware Co-Design",
            "category": "Workshop",
            "duration_hours": 18.0,
            "start_date": "2025-07-02",
            "end_date": "2025-07-04",
            "year": 2025,
            "organizer": "IISc Bengaluru",
            "description": "Quantization-aware training for microcontroller neural accelerators.",
        },
    )

    # 2. Honest fallback check when model is invalid/unavailable
    monkeypatch.setenv("GROQ_MODEL", "deprecated-invalid-model")
    get_settings.cache_clear()
    fb = admin_client.post(f"/api/rag/faculty/{fac['id']}/summary")
    assert fb.status_code == 200
    fb_data = fb.json()
    assert fb_data["used_fallback"] is True
    assert fb_data["generation_status"] == "fallback"
    assert fb_data["ai_source"] == "rag_structured_fallback"
    assert fb_data["groq_model"] is None
    assert fb_data["model_error"]

    # 3. Verify openai/gpt-oss-120b RAG generation (live if reachable, plus deterministic mocked verification)
    monkeypatch.setenv("GROQ_MODEL", "openai/gpt-oss-120b")
    get_settings.cache_clear()
    live_settings = get_settings()
    if live_settings.groq_api_key and live_settings.groq_api_key != "your_groq_api_key_here":
        live_fac = admin_client.post(f"/api/rag/faculty/{fac['id']}/summary")
        assert live_fac.status_code == 200
        lf = live_fac.json()
        if lf["ai_source"] == "groq_rag":
            assert lf["used_fallback"] is False
            assert lf["generation_status"] == "generated"
            assert lf["groq_model"] == "openai/gpt-oss-120b"
            assert lf["model_error"] is None
            assert "TinyML" in lf["summary_text"] or "IISc" in lf["summary_text"]
        else:
            # Offline/rate-limited runtime must honestly report fallback instead of claiming success
            assert lf["used_fallback"] is True
            assert lf["generation_status"] == "fallback"
            assert lf["groq_model"] is None
            assert lf["model_error"]

        live_dept = admin_client.post(
            "/api/rag/college-insights", params={"department": "CSE"}
        )
        assert live_dept.status_code == 200
        ld = live_dept.json()
        assert ld["chunk_count_retrieved"] >= 1
        if ld["ai_source"] == "groq_rag":
            assert ld["used_fallback"] is False
            assert ld["groq_model"] == "openai/gpt-oss-120b"
            assert "CSE" in ld["summary_text"]
        else:
            assert ld["used_fallback"] is True
            assert ld["model_error"]

    # Deterministic check that rag_service sends GROQ_MODEL=openai/gpt-oss-120b + retrieved chunks
    from types import SimpleNamespace
    from app.services import rag_service

    captured_calls: list[dict] = []

    class _FakeCompletions:
        def create(self, **kwargs):
            captured_calls.append(kwargs)
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        finish_reason="stop",
                        message=SimpleNamespace(
                            content="Verified grounded output referencing Edge TinyML Hardware Co-Design at IISc Bengaluru [fdp:1]."
                        ),
                    )
                ]
            )

    class _FakeGroq:
        def __init__(self, **_kwargs):
            self.chat = SimpleNamespace(completions=_FakeCompletions())

    monkeypatch.setenv("GROQ_API_KEY", "gsk_test_dummy_key_for_unit_verification")
    get_settings.cache_clear()
    monkeypatch.setattr(rag_service, "Groq", _FakeGroq)

    mocked_fac = admin_client.post(f"/api/rag/faculty/{fac['id']}/summary")
    assert mocked_fac.status_code == 200
    mf = mocked_fac.json()
    assert mf["ai_source"] == "groq_rag"
    assert mf["used_fallback"] is False
    assert mf["generation_status"] == "generated"
    assert mf["groq_model"] == "openai/gpt-oss-120b"
    assert mf["model_error"] is None
    assert "TinyML" in mf["summary_text"]
    assert captured_calls and captured_calls[0]["model"] == "openai/gpt-oss-120b"
    assert any(
        "Edge TinyML Hardware Co-Design" in m["content"]
        for m in captured_calls[0]["messages"]
    )

    bulk_res = admin_client.post(
        "/api/reports/bulk-individual",
        json={
            "scope": "selected",
            "faculty_ids": [fac["id"]],
            "include_pdf": True,
            "include_excel": False,
        },
    )
    assert bulk_res.status_code == 200
    history = admin_client.get("/api/reports/history", params={"faculty_id": fac["id"]}).json()
    pdf_hist = [h for h in history if h["file_format"] == "PDF"]
    assert pdf_hist and pdf_hist[0]["groq_model"] == "openai/gpt-oss-120b"
    get_settings.cache_clear()
