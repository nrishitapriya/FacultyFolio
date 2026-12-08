from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
import httpx
from fastapi.testclient import TestClient


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def test_health_endpoints_and_lb_configs_present(client: TestClient) -> None:
    # Existing /health stays exact + returns non-secret X-Backend-Instance header
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json() == {"status": "ok"}
    assert h.headers.get("x-backend-instance")

    api_h = client.get("/api/health")
    assert api_h.status_code == 200
    assert api_h.json()["status"] == "ok"
    assert api_h.json()["instance"]

    ready = client.get("/health/ready")
    assert ready.status_code == 200
    rjson = ready.json()
    assert rjson["status"] == "ready"
    assert rjson["database"] == "connected"
    assert rjson["storage"] == "accessible"

    assert client.get("/api/health/ready").status_code == 200

    repo_root = Path(__file__).resolve().parents[2]
    nginx_conf = (repo_root / "nginx" / "nginx.conf").read_text(encoding="utf-8")
    assert "upstream facultyfolio_backend" in nginx_conf
    assert "backend-1:8000" in nginx_conf
    assert "backend-2:8000" in nginx_conf
    assert "backend-3:8000" in nginx_conf
    assert "/nginx-health" in nginx_conf

    compose_txt = (repo_root / "docker-compose.yml").read_text(encoding="utf-8")
    assert "./backend/data:/app/data" in compose_txt
    assert "nginx:1.27-alpine" in compose_txt
    assert (repo_root / "backend" / "Dockerfile").is_file()


def test_multi_instance_round_robin_shared_db_storage_jwt_and_concurrency(
    tmp_path: Path,
) -> None:
    backend_dir = Path(__file__).resolve().parents[1]
    shared_db = (tmp_path / "shared_fds.db").resolve()
    shared_uploads = (tmp_path / "shared_uploads").resolve()
    shared_chroma = (tmp_path / "shared_chroma").resolve()
    shared_uploads.mkdir(parents=True, exist_ok=True)
    shared_chroma.mkdir(parents=True, exist_ok=True)

    ports = [_find_free_port() for _ in range(3)]
    instance_names = ["backend-1", "backend-2", "backend-3"]
    base_urls = [f"http://127.0.0.1:{p}" for p in ports]
    shared_jwt_secret = "shared-multi-instance-jwt-secret-key-32-chars-minimum"

    procs: list[subprocess.Popen] = []
    log_handles = []
    try:
        for port, inst_name in zip(ports, instance_names):
            env = os.environ.copy()
            env.update(
                {
                    "INSTANCE_ID": inst_name,
                    "DATABASE_URL": f"sqlite:///{shared_db.as_posix()}",
                    "UPLOAD_DIR": str(shared_uploads),
                    "VECTOR_STORE_DIR": str(shared_chroma),
                    "JWT_SECRET_KEY": shared_jwt_secret,
                    "INITIAL_ADMIN_NAME": "LB Admin",
                    "INITIAL_ADMIN_EMAIL": "lb.admin@college.edu",
                    "INITIAL_ADMIN_PASSWORD": "AdminPass123!",
                }
            )
            log_path = tmp_path / f"{inst_name}.log"
            log_f = open(log_path, "w", encoding="utf-8")
            log_handles.append((inst_name, log_path, log_f))
            proc = subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "uvicorn",
                    "app.main:app",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    str(port),
                ],
                cwd=str(backend_dir),
                env=env,
                stdout=log_f,
                stderr=subprocess.STDOUT,
            )
            procs.append(proc)

        # Wait until all 3 instances pass /health/ready
        with httpx.Client(timeout=5.0) as http:
            deadline = time.monotonic() + 45.0
            for idx, url in enumerate(base_urls):
                while True:
                    exit_code = procs[idx].poll()
                    if exit_code is not None:
                        log_handles[idx][2].flush()
                        log_txt = log_handles[idx][1].read_text(encoding="utf-8", errors="replace")
                        raise RuntimeError(
                            f"Instance {instance_names[idx]} exited ({exit_code}):\n{log_txt}"
                        )
                    if time.monotonic() > deadline:
                        log_handles[idx][2].flush()
                        log_txt = log_handles[idx][1].read_text(encoding="utf-8", errors="replace")
                        raise TimeoutError(
                            f"Instance {instance_names[idx]} did not become ready:\n{log_txt}"
                        )
                    try:
                        resp = http.get(f"{url}/health/ready")
                        if resp.status_code == 200 and resp.json()["status"] == "ready":
                            assert resp.json()["instance"] == instance_names[idx]
                            break
                    except Exception:
                        pass
                    time.sleep(0.25)

            # Simulate Round Robin distribution across 9 sequential requests
            seen_instances: list[str] = []
            for req_idx in range(9):
                target_url = base_urls[req_idx % len(base_urls)]
                r = http.get(f"{target_url}/api/health")
                assert r.status_code == 200
                seen_instances.append(r.headers.get("x-backend-instance", ""))
            assert seen_instances == [
                "backend-1",
                "backend-2",
                "backend-3",
                "backend-1",
                "backend-2",
                "backend-3",
                "backend-1",
                "backend-2",
                "backend-3",
            ]

            # Login as Admin on instance 1 -> use token cleanly on instances 2 & 3
            login_resp = http.post(
                f"{base_urls[0]}/api/auth/login",
                json={"email": "lb.admin@college.edu", "password": "AdminPass123!"},
            )
            assert login_resp.status_code == 200, login_resp.text
            admin_headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

            assert http.get(f"{base_urls[1]}/api/auth/me", headers=admin_headers).status_code == 200
            assert http.get(f"{base_urls[2]}/api/auth/me", headers=admin_headers).status_code == 200

            # Create Faculty on instance 1, create FDP on instance 2, verify read on instance 3
            fac = http.post(
                f"{base_urls[0]}/api/faculty",
                headers=admin_headers,
                json={
                    "faculty_name": "Dr. Shared Storage",
                    "employee_id": "LB101",
                    "department": "CSE",
                    "designation": "Professor",
                    "email": "lb101@college.edu",
                },
            ).json()

            fdp = http.post(
                f"{base_urls[1]}/api/fdps",
                headers=admin_headers,
                json={
                    "faculty_id": fac["id"],
                    "program_name": "Distributed Systems Architecture",
                    "category": "FDP",
                    "duration_hours": 12.0,
                    "start_date": "2025-08-01",
                    "end_date": "2025-08-02",
                    "year": 2025,
                    "organizer": "NIT Trichy",
                },
            )
            assert fdp.status_code == 201

            list_from_3 = http.get(f"{base_urls[2]}/api/fdps", headers=admin_headers)
            assert list_from_3.status_code == 200
            assert any(item["program_name"] == "Distributed Systems Architecture" for item in list_from_3.json())

            # Upload PDF certificate on instance 2 -> download from instance 3 (shared storage!)
            pdf_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"
            up = http.post(
                f"{base_urls[1]}/api/documents/upload",
                headers=admin_headers,
                data={
                    "title": "Shared LB Cert",
                    "document_type": "FDP_CERTIFICATE",
                    "faculty_id": str(fac["id"]),
                    "fdp_record_id": str(fdp.json()["id"]),
                },
                files={"file": ("shared_cert.pdf", pdf_bytes, "application/pdf")},
            )
            assert up.status_code == 201
            doc_id = up.json()["id"]

            dl_from_3 = http.get(
                f"{base_urls[2]}/api/documents/{doc_id}/file?download=true",
                headers=admin_headers,
            )
            assert dl_from_3.status_code == 200
            assert dl_from_3.content == pdf_bytes

            # Preserve HOD/Faculty RBAC cross-instance: create Faculty user on instance 1, check isolation on instance 3
            assert (
                http.post(
                    f"{base_urls[0]}/api/users",
                    headers=admin_headers,
                    json={
                        "full_name": fac["faculty_name"],
                        "email": fac["email"],
                        "password": "FacultyPass123!",
                        "role": "FACULTY",
                        "faculty_id": fac["id"],
                    },
                ).status_code
                == 201
            )
            fac_login = http.post(
                f"{base_urls[1]}/api/auth/login",
                json={"email": fac["email"], "password": "FacultyPass123!"},
            )
            assert fac_login.status_code == 200
            fac_headers = {"Authorization": f"Bearer {fac_login.json()['access_token']}"}
            assert http.get(f"{base_urls[2]}/api/users", headers=fac_headers).status_code == 403
            assert http.get(f"{base_urls[2]}/api/faculty/{fac['id']}", headers=fac_headers).status_code == 200

        # Concurrent requests spread Round Robin across all 3 live instances
        def _concurrent_call(idx: int) -> tuple[int, str]:
            target_url = base_urls[idx % len(base_urls)]
            with httpx.Client(timeout=10.0) as worker_http:
                res = worker_http.get(f"{target_url}/api/fdps", headers=admin_headers)
                return res.status_code, res.headers.get("x-backend-instance", "")

        with ThreadPoolExecutor(max_workers=12) as pool:
            results = list(pool.map(_concurrent_call, range(30)))

        assert all(code == 200 for code, _inst in results)
        assert {inst for _code, inst in results} == {"backend-1", "backend-2", "backend-3"}
    finally:
        for proc in procs:
            proc.terminate()
        for proc in procs:
            try:
                proc.wait(timeout=5)
            except Exception:
                proc.kill()
        for _name, _p, lf in log_handles:
            lf.close()
