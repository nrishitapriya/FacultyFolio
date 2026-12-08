from collections.abc import Generator
import hashlib
import logging
import math
from pathlib import Path
import chromadb
from chromadb.api.types import Documents, EmbeddingFunction, Embeddings
from groq import Groq
from pydantic import BaseModel
from pypdf import PdfReader
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.dependencies import ensure_faculty_profile_link, ensure_hod_department
from app.core.exceptions import ForbiddenError, NotFoundError
from app.models.academic_activity import AcademicActivity
from app.models.document import Document
from app.models.faculty import Faculty
from app.models.fdp_record import FDPRecord
from app.models.user import User, UserRole

logger = logging.getLogger(__name__)

COLLECTION_NAME = "facultyfolio_rag_v1"
_CLIENT_CACHE: dict[str, chromadb.ClientAPI] = {}
_EMBEDDER_CACHE: tuple[str, EmbeddingFunction] | None = None


class LocalHashEmbeddingFunction(EmbeddingFunction[Documents]):
    """Deterministic 384-dim L2-normalized local text embedding fallback for offline runtimes."""

    DIM = 384

    def __init__(self) -> None:
        pass

    @staticmethod
    def name() -> str:
        return "local-384d-hash-trigram"

    def __call__(self, input: Documents) -> Embeddings:
        vectors: list[list[float]] = []
        for doc in input:
            vec = [0.0] * self.DIM
            text = (doc or "").lower()
            # Combine word unigrams and character trigrams for semantic + lexical similarity
            tokens = [t for t in text.split() if t]
            features = list(tokens)
            for i in range(max(0, len(text) - 2)):
                features.append(text[i : i + 3])
            for feat in features:
                digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
                idx = int.from_bytes(digest[:4], "little") % self.DIM
                sign = 1.0 if (digest[4] & 1) == 0 else -1.0
                vec[idx] += sign
            norm = math.sqrt(sum(v * v for v in vec))
            if norm > 0:
                vec = [round(v / norm, 6) for v in vec]
            vectors.append(vec)
        return vectors


def _get_embedding_function() -> tuple[str, EmbeddingFunction]:
    global _EMBEDDER_CACHE
    if _EMBEDDER_CACHE is not None:
        return _EMBEDDER_CACHE

    onnx_model_path = (
        Path.home()
        / ".cache"
        / "chroma"
        / "onnx_models"
        / "all-MiniLM-L6-v2"
        / "onnx"
        / "model.onnx"
    )
    if onnx_model_path.is_file():
        try:
            from chromadb.utils.embedding_functions import DefaultEmbeddingFunction

            ef = DefaultEmbeddingFunction()
            probe = ef(["faculty development workshop"])
            if probe and len(probe[0]) > 0:
                _EMBEDDER_CACHE = ("onnx-all-MiniLM-L6-v2", ef)
                return _EMBEDDER_CACHE
        except Exception as exc:
            logger.info("Using deterministic local dense embedding fallback (%s)", exc)

    _EMBEDDER_CACHE = ("local-384d-hash-trigram", LocalHashEmbeddingFunction())
    return _EMBEDDER_CACHE


def reset_vector_client_cache() -> None:
    """Clear cached ChromaDB clients (useful when test fixtures swap VECTOR_STORE_DIR)."""
    _CLIENT_CACHE.clear()


def _get_collection():
    settings = get_settings()
    store_path = str(Path(settings.vector_store_dir).resolve())
    Path(store_path).mkdir(parents=True, exist_ok=True)
    client = _CLIENT_CACHE.get(store_path)
    if client is None:
        client = chromadb.PersistentClient(path=store_path)
        _CLIENT_CACHE[store_path] = client

    model_name, ef = _get_embedding_function()
    collection = client.get_or_create_collection(
        name=COLLECTION_NAME,
        embedding_function=ef,
        metadata={"hnsw:space": "cosine", "embedding_model": model_name},
    )
    return collection, model_name, store_path


class RetrievedChunk(BaseModel):
    source_key: str
    source_type: str
    title: str
    citation: str
    snippet: str
    faculty_id: int
    year: int | None = None
    relevance_score: float | None = None


class RagSummaryResponse(BaseModel):
    faculty_id: int | None = None
    scope: str
    query: str
    embedding_model: str
    ai_source: str
    groq_model: str | None = None
    used_fallback: bool = False
    generation_status: str = "generated"
    model_error: str | None = None
    chunk_count_retrieved: int
    retrieved_sources: list[RetrievedChunk]
    summary_text: str


class RagStatusResponse(BaseModel):
    vector_store_dir: str
    collection_name: str
    embedding_model: str
    indexed_chunks: int


def _chunk_text(text: str, chunk_size: int = 500, overlap: int = 80) -> list[str]:
    clean = " ".join((text or "").split())
    if not clean:
        return []
    if len(clean) <= chunk_size:
        return [clean]
    chunks: list[str] = []
    start = 0
    step = max(100, chunk_size - overlap)
    while start < len(clean):
        piece = clean[start : start + chunk_size].strip()
        if piece:
            chunks.append(piece)
        if start + chunk_size >= len(clean):
            break
        start += step
    return chunks


def _extract_pdf_text(file_path: Path, max_chars: int = 8000) -> str:
    """Extract readable text from an uploaded PDF certificate or supporting file."""
    if not file_path.exists() or file_path.suffix.lower() != ".pdf":
        return ""
    try:
        reader = PdfReader(str(file_path))
        parts: list[str] = []
        total = 0
        for page in reader.pages[:8]:
            txt = (page.extract_text() or "").strip()
            if txt:
                parts.append(txt)
                total += len(txt)
                if total >= max_chars:
                    break
        return "\n".join(parts)[:max_chars]
    except Exception as exc:
        logger.debug("PDF extraction skipped for %s: %s", file_path.name, exc)
        return ""


def _upsert_source(
    collection,
    *,
    source_key: str,
    source_type: str,
    title: str,
    citation: str,
    raw_text: str,
    faculty_id: int,
    employee_id: str,
    department: str,
    year: int | None = None,
    approval_status: str = "APPROVED",
) -> int:
    settings = get_settings()
    try:
        collection.delete(where={"source_key": source_key})
    except Exception:
        pass

    chunks = _chunk_text(
        raw_text, chunk_size=settings.rag_chunk_size, overlap=settings.rag_chunk_overlap
    )
    if not chunks:
        return 0

    ids = [f"{source_key}:chunk:{idx}" for idx in range(len(chunks))]
    metadatas = [
        {
            "source_key": source_key,
            "source_type": source_type,
            "title": title[:200],
            "citation": citation[:160],
            "faculty_id": int(faculty_id),
            "employee_id": employee_id,
            "department": department,
            "department_lower": department.strip().lower(),
            "year": int(year) if year is not None else 0,
            "approval_status": approval_status,
            "chunk_index": idx,
        }
        for idx in range(len(chunks))
    ]
    collection.upsert(ids=ids, documents=chunks, metadatas=metadatas)
    return len(chunks)


def remove_source_from_index(source_key: str) -> None:
    """Remove stale vector chunks when a source record is deleted."""
    try:
        collection, _m, _p = _get_collection()
        collection.delete(where={"source_key": source_key})
    except Exception as exc:
        logger.debug("Unable to remove source %s from vector index: %s", source_key, exc)


def sync_faculty_profile(db: Session, faculty_id: int) -> int:
    """Extract and upsert all records (profile, FDPs, activities, documents) for one faculty."""
    faculty = (
        db.query(Faculty)
        .options(
            joinedload(Faculty.fdp_records).joinedload(FDPRecord.documents),
            joinedload(Faculty.academic_activities),
            joinedload(Faculty.documents),
        )
        .filter(Faculty.id == faculty_id)
        .first()
    )
    if not faculty:
        return 0

    collection, _m, _p = _get_collection()
    # Remove any old chunks for this faculty cleanly before re-indexing
    try:
        collection.delete(where={"faculty_id": int(faculty.id)})
    except Exception:
        pass

    chunk_total = 0
    profile_text = (
        f"Faculty Profile [profile:{faculty.id}]: {faculty.faculty_name} (Employee ID: {faculty.employee_id}). "
        f"Department: {faculty.department}. Designation: {faculty.designation}. Email: {faculty.email}. "
        f"Qualification: {faculty.qualification or 'Not recorded'}. "
        f"Specialization: {faculty.specialization or 'Not recorded'}. "
        f"Experience Years: {faculty.experience_years if faculty.experience_years is not None else 'Not recorded'}. "
        f"Bio: {faculty.bio or 'Not recorded'}."
    )
    chunk_total += _upsert_source(
        collection,
        source_key=f"profile:{faculty.id}",
        source_type="profile",
        title=f"{faculty.faculty_name} Profile",
        citation=f"profile:{faculty.id} ({faculty.employee_id})",
        raw_text=profile_text,
        faculty_id=faculty.id,
        employee_id=faculty.employee_id,
        department=faculty.department,
    )

    for rec in faculty.fdp_records or []:
        doc_names = ", ".join(d.original_filename for d in (rec.documents or [])) or "No certificate file attached"
        fdp_text = (
            f"FDP Record [fdp:{rec.id}] for {faculty.faculty_name} ({faculty.employee_id}, {faculty.department}): "
            f"Program Title: {rec.program_name}. Category: {rec.category}. Organizer: {rec.organizer}. "
            f"Dates: {rec.start_date} to {rec.end_date} (Year: {rec.year}). "
            f"Duration: {rec.duration_hours} hours. Approval Status: {rec.approval_status or 'APPROVED'}. "
            f"Program Description & Outcomes: {rec.description or 'No additional description recorded'}. "
            f"Attached Certificates: {doc_names}."
        )
        chunk_total += _upsert_source(
            collection,
            source_key=f"fdp:{rec.id}",
            source_type="fdp",
            title=rec.program_name,
            citation=f"fdp:{rec.id} ({rec.program_name[:60]})",
            raw_text=fdp_text,
            faculty_id=faculty.id,
            employee_id=faculty.employee_id,
            department=faculty.department,
            year=rec.year,
            approval_status=(rec.approval_status or "APPROVED").upper(),
        )

    for act in faculty.academic_activities or []:
        act_type_str = (
            act.activity_type.value
            if hasattr(act.activity_type, "value")
            else str(act.activity_type)
        )
        act_text = (
            f"Academic Activity [activity:{act.id}] for {faculty.faculty_name} ({faculty.employee_id}): "
            f"Type: {act_type_str}. Title: {act.title}. Organization: {act.organization}. "
            f"Role: {act.role_in_activity or 'Participant'}. Level: {act.level or 'Not specified'}. "
            f"Date: {act.activity_date} (Year: {act.year}). "
            f"Duration Hours: {act.duration_hours if act.duration_hours is not None else 'Not specified'}. "
            f"Credential / DOI: {act.credential_or_doi or 'None'}. "
            f"Details: {act.description or 'No additional details recorded'}."
        )
        chunk_total += _upsert_source(
            collection,
            source_key=f"activity:{act.id}",
            source_type="activity",
            title=act.title,
            citation=f"activity:{act.id} ({act_type_str})",
            raw_text=act_text,
            faculty_id=faculty.id,
            employee_id=faculty.employee_id,
            department=faculty.department,
            year=act.year,
        )

    for doc in faculty.documents or []:
        extracted = ""
        if doc.content_type == "application/pdf" and doc.storage_path:
            extracted = _extract_pdf_text(Path(doc.storage_path))
        doc_text = (
            f"Uploaded Document/Certificate [document:{doc.id}] for {faculty.faculty_name} ({faculty.employee_id}): "
            f"Title: {doc.title}. Document Type: {doc.document_type}. Filename: {doc.original_filename}. "
            f"Linked FDP ID: {doc.fdp_record_id or 'None'}. Linked Activity ID: {doc.activity_id or 'None'}. "
            f"Extracted Certificate Text: {extracted or 'Image or non-extractable document metadata only'}."
        )
        chunk_total += _upsert_source(
            collection,
            source_key=f"document:{doc.id}",
            source_type="document",
            title=doc.title,
            citation=f"document:{doc.id} ({doc.original_filename})",
            raw_text=doc_text,
            faculty_id=faculty.id,
            employee_id=faculty.employee_id,
            department=faculty.department,
        )

    return chunk_total


def ensure_faculty_indexed(db: Session, faculty_id: int) -> None:
    """Ensure a faculty member's records exist in ChromaDB before retrieval."""
    sync_faculty_profile(db, faculty_id)


def reindex_all(db: Session, faculty_id: int | None = None) -> RagStatusResponse:
    """Rebuild vector index for one faculty member or the entire institution."""
    if faculty_id is not None:
        sync_faculty_profile(db, faculty_id)
    else:
        ids = [row[0] for row in db.query(Faculty.id).all()]
        existing_set = set(ids)
        collection, _m, _p = _get_collection()
        # Clear completely to purge deleted faculty stale chunks
        try:
            all_ids = collection.get().get("ids", [])
            if all_ids:
                collection.delete(ids=all_ids)
        except Exception:
            pass
        for fid in existing_set:
            sync_faculty_profile(db, fid)
    return get_rag_status()


def get_rag_status() -> RagStatusResponse:
    collection, model_name, store_path = _get_collection()
    return RagStatusResponse(
        vector_store_dir=store_path,
        collection_name=COLLECTION_NAME,
        embedding_model=model_name,
        indexed_chunks=collection.count(),
    )


def retrieve_authorized_context(
    db: Session,
    *,
    query: str,
    current_user: User | None = None,
    faculty_id: int | None = None,
    department: str | None = None,
    year: int | None = None,
    top_k: int | None = None,
    approved_only: bool = True,
) -> tuple[list[RetrievedChunk], str]:
    """Retrieve RBAC-scoped chunks from ChromaDB strictly bounded to caller permissions."""
    if current_user is not None:
        if current_user.role == UserRole.FACULTY.value:
            own_id = ensure_faculty_profile_link(current_user)
            if faculty_id is not None and faculty_id != own_id:
                raise ForbiddenError("You can only retrieve RAG context for your own profile.")
            faculty_id = own_id
        elif current_user.role == UserRole.HOD.value:
            hod_dept = ensure_hod_department(current_user)
            if department and department.strip().lower() != hod_dept.lower():
                raise ForbiddenError("You cannot retrieve RAG context outside your department.")
            department = hod_dept

    if faculty_id is not None:
        ensure_faculty_indexed(db, faculty_id)
    else:
        collection_probe, _m, _p = _get_collection()
        if collection_probe.count() == 0:
            reindex_all(db)

    collection, model_name, _p = _get_collection()
    total_chunks = collection.count()
    if total_chunks == 0:
        return [], model_name

    clauses: list[dict] = []
    if faculty_id is not None:
        clauses.append({"faculty_id": int(faculty_id)})
    if department and department.strip():
        clauses.append({"department_lower": department.strip().lower()})
    if year is not None:
        clauses.append({"year": {"$in": [int(year), 0]}})
    if approved_only:
        clauses.append({"approval_status": "APPROVED"})

    where_filter = None
    if len(clauses) == 1:
        where_filter = clauses[0]
    elif len(clauses) > 1:
        where_filter = {"$and": clauses}

    limit = min(top_k or get_settings().rag_top_k, max(1, total_chunks))
    try:
        res = collection.query(
            query_texts=[query],
            n_results=limit,
            where=where_filter,
        )
    except Exception as exc:
        logger.warning("[RAG Retrieval Error] Vector query failed: %s", exc)
        return [], model_name

    docs = (res.get("documents") or [[]])[0]
    metas = (res.get("metadatas") or [[]])[0]
    dists = (res.get("distances") or [[]])[0]

    chunks: list[RetrievedChunk] = []
    for doc_txt, meta, dist in zip(docs, metas, dists):
        if not meta:
            continue
        score = round(max(0.0, 1.0 - float(dist)), 4) if dist is not None else None
        chunks.append(
            RetrievedChunk(
                source_key=str(meta.get("source_key", "")),
                source_type=str(meta.get("source_type", "")),
                title=str(meta.get("title", "")),
                citation=str(meta.get("citation", "")),
                snippet=doc_txt,
                faculty_id=int(meta.get("faculty_id", 0)),
                year=meta.get("year") or None,
                relevance_score=score,
            )
        )
    return chunks, model_name


def _classify_groq_error(model_name: str, exc: Exception) -> str:
    msg = str(exc)
    lower = msg.lower()
    if "model_not_found" in lower or "does not exist" in lower:
        return f"Groq model '{model_name}' not found or unavailable."
    if "401" in lower or "invalid_api_key" in lower or "authentication" in lower:
        return "Groq API authentication failed (verify GROQ_API_KEY)."
    if "429" in lower or "rate_limit" in lower or "rate limit" in lower:
        return f"Groq rate limit reached for model '{model_name}'."
    if "timeout" in lower:
        return f"Groq request timed out for model '{model_name}'."
    return f"Groq model '{model_name}' request failed: {msg[:180]}"


def _call_groq_rag(system_prompt: str, user_prompt: str) -> tuple[str | None, str | None]:
    settings = get_settings()
    model_name = settings.resolved_groq_model
    api_key = (settings.groq_api_key or "").strip()
    if not api_key or api_key == "your_groq_api_key_here":
        logger.info(
            "[Groq Model Skipped] GROQ_API_KEY is not configured; using RAG grounded fallback (target model=%s).",
            model_name,
        )
        return None, "GROQ_API_KEY is not configured."
    try:
        client = Groq(api_key=api_key, timeout=15.0, max_retries=0)
        completion = client.chat.completions.create(
            model=model_name,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.2,
            max_tokens=2048,
        )
        choice = completion.choices[0] if completion.choices else None
        content = choice.message.content if choice and choice.message else None
        clean = content.strip() if content else ""
        if not clean:
            finish_reason = getattr(choice, "finish_reason", None)
            err = f"Groq model '{model_name}' returned empty content (finish_reason={finish_reason})."
            logger.warning("[Groq Model Error] %s", err)
            return None, err
        return clean, None
    except Exception as exc:
        err = _classify_groq_error(model_name, exc)
        logger.warning("[Groq Model Error] %s (raw=%s)", err, exc)
        return None, err


def generate_rag_faculty_summary(
    db: Session,
    faculty_id: int,
    *,
    current_user: User | None = None,
    year: int | None = None,
    period_type: str = "all",
    start_date=None,
    end_date=None,
    use_groq: bool = True,
) -> RagSummaryResponse:
    """Retrieve faculty-scoped chunks from ChromaDB and generate an evidence-grounded summary."""
    from app.services import performance_service

    if current_user is not None:
        if current_user.role == UserRole.FACULTY.value:
            own_id = ensure_faculty_profile_link(current_user)
            if faculty_id != own_id:
                raise ForbiddenError("You can only generate RAG summaries for your own profile.")
        elif current_user.role == UserRole.HOD.value:
            fac = db.query(Faculty).filter(Faculty.id == faculty_id).first()
            if not fac:
                raise NotFoundError(f"Faculty member with id={faculty_id} was not found.")
            hod_dept = ensure_hod_department(current_user)
            if fac.department.strip().lower() != hod_dept.lower():
                raise ForbiddenError("You cannot access faculty outside your department.")

    report_data = performance_service.build_individual_performance_report_data(
        db,
        faculty_id,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )

    query = (
        f"Faculty development overview, workshops, certifications, training hours, learning outcomes, "
        f"skills gained, achievements, and certificates for {report_data.faculty_name} ({report_data.employee_id})"
    )
    chunks, embedding_model = retrieve_authorized_context(
        db,
        query=query,
        current_user=current_user,
        faculty_id=faculty_id,
        year=year,
        top_k=12,
        approved_only=True,
    )

    context_block = "\n\n".join(
        f"[{c.citation}] {c.snippet}" for c in chunks
    ) or "No indexed source chunks found."

    system_prompt = (
        "You are an academic evaluation analyst inside a RAG pipeline. "
        "STRICT RULES: Use ONLY the verified statistics and retrieved database chunks provided. "
        "Cite source IDs like [fdp:12] or [document:4] whenever referencing records or certificates. "
        "NEVER invent FDPs, skills, outcomes, certificates, hours, or numeric scores. "
        "Explicitly state 'Not available in recorded data' when information is absent."
    )
    user_prompt = (
        f"Faculty: {report_data.faculty_name} ({report_data.employee_id}), "
        f"Department: {report_data.department}, Designation: {report_data.designation}\n"
        f"Period: {report_data.resolved_period.period_label}\n"
        f"Verified Python Statistics -> Approved FDPs: {report_data.total_fdps}, "
        f"Approved Training Hours: {report_data.total_training_hours}, "
        f"Workshops: {report_data.workshops}, Seminars: {report_data.seminars}, "
        f"Conferences: {report_data.conferences}, Certifications: {report_data.certifications}.\n\n"
        f"Retrieved Vector Context:\n{context_block}\n\n"
        "Write structured sections covering:\n"
        "1. Professional development overview\n"
        "2. FDP participation analysis\n"
        "3. Major learning areas & subjects (from recorded titles/descriptions)\n"
        "4. Skills and competencies gained (only if explicitly supported by records)\n"
        "5. Training hours and category-wise participation\n"
        "6. Year-wise development progress\n"
        "7. Notable achievements\n"
        "8. Areas with limited recorded participation\n"
        "9. Evidence-based recommendations for future development"
    )

    ai_source = "rag_structured_fallback"
    used_model = None
    used_fallback = True
    generation_status = "fallback"
    model_error: str | None = None
    summary_text = ""

    if use_groq and chunks:
        groq_out, model_error = _call_groq_rag(system_prompt, user_prompt)
        if groq_out:
            summary_text = groq_out
            ai_source = "groq_rag"
            used_model = get_settings().resolved_groq_model
            used_fallback = False
            generation_status = "generated"
            model_error = None
    elif use_groq and not chunks:
        model_error = "No vector chunks retrieved from ChromaDB for Groq context."
    else:
        model_error = "Groq generation bypassed in batch mode; grounded retrieval summary used."

    if not summary_text:
        citations = ", ".join(dict.fromkeys(c.citation for c in chunks[:8])) or "profile only"
        cats = ", ".join(
            f"{c.category} ({c.fdp_count} programs, {c.total_hours} hrs)"
            for c in report_data.category_breakdown
        ) or "None recorded in scope"
        yrs = ", ".join(
            f"{y.year} ({y.fdp_count} programs, {y.total_hours} hrs)"
            for y in report_data.year_breakdown
        ) or "None recorded in scope"
        subjects = ", ".join(r.program_name for r in report_data.fdp_records[:5]) or "None recorded"
        summary_text = "\n".join(
            [
                f"1. Professional Development Overview: {report_data.faculty_name} ({report_data.employee_id}, {report_data.department}) completed {report_data.total_fdps} approved FDP(s) totaling {report_data.total_training_hours} hours during {report_data.resolved_period.period_label}.",
                f"2. FDP Participation Analysis: Breakdown includes {report_data.workshops} workshop(s), {report_data.seminars} seminar(s), {report_data.conferences} conference(s), and {report_data.certifications} certification(s).",
                f"3. Major Learning Areas: {subjects}.",
                f"4. Skills & Competencies Gained: Grounded strictly in recorded descriptions/certificates ({len([r for r in report_data.fdp_records if r.description])} program description(s) recorded; unrecorded skills are not inferred).",
                f"5. Category-wise Participation: {cats}.",
                f"6. Year-wise Progress: {yrs}.",
                f"7. Notable Achievements: {len(report_data.academic_activities)} supplementary academic activity record(s) in scope.",
                f"8. Limited Participation Areas: {'; '.join(report_data.limited_participation_areas) if report_data.limited_participation_areas else 'Balanced participation across tracked categories.'}",
                f"9. Evidence-Based Recommendations: Maintain periodic documentation and supporting certificate uploads for future appraisals. (Grounded Sources: {citations})",
            ]
        )

    return RagSummaryResponse(
        faculty_id=faculty_id,
        scope=f"Faculty {report_data.employee_id} ({report_data.resolved_period.period_label})",
        query=query,
        embedding_model=embedding_model,
        ai_source=ai_source,
        groq_model=used_model,
        used_fallback=used_fallback,
        generation_status=generation_status,
        model_error=model_error,
        chunk_count_retrieved=len(chunks),
        retrieved_sources=chunks,
        summary_text=summary_text,
    )


def generate_rag_college_insights(
    db: Session,
    *,
    current_user: User | None = None,
    department: str | None = None,
    year: int | None = None,
    period_type: str = "all",
    start_date=None,
    end_date=None,
    use_groq: bool = True,
) -> RagSummaryResponse:
    """Admin-only RAG-based college/department institutional insights grounded in DB & ChromaDB."""
    from app.services import performance_service

    if current_user is not None and current_user.role != UserRole.ADMIN.value:
        raise ForbiddenError("College-wide RAG insights are restricted to Administrators.")

    analytics = performance_service.get_college_performance_analytics(
        db,
        department=department,
        period_type=period_type,
        year=year,
        start_date=start_date,
        end_date=end_date,
    )

    reindex_all(db)
    query = (
        f"Department trends, popular FDP categories, training programs, participation gaps, "
        f"and faculty development patterns across {department or 'all departments'}"
    )
    chunks, embedding_model = retrieve_authorized_context(
        db,
        query=query,
        current_user=current_user,
        department=department,
        year=year,
        top_k=15,
        approved_only=True,
    )

    context_block = "\n\n".join(
        f"[{c.citation}] {c.snippet}" for c in chunks
    ) or "No indexed records available."

    dept_summary = "; ".join(
        f"{d.department}: {d.faculty_count} faculty, {d.fdp_count} FDPs, {d.total_hours} hrs"
        for d in analytics.department_stats
    ) or "None"
    cat_summary = "; ".join(
        f"{c.category}: {c.fdp_count} FDPs ({c.share_percent}%)"
        for c in analytics.category_distribution
    ) or "None"

    system_prompt = (
        "You are an institutional academic planning analyst. Use ONLY the verified statistics and "
        "retrieved vector records. Cite record IDs like [fdp:1] where applicable. Never fabricate data."
    )
    user_prompt = (
        f"Institution: {analytics.institution_name}\n"
        f"Scope: {analytics.selected_department or 'College-Wide'} | Period: {analytics.resolved_period.period_label}\n"
        f"Verified Metrics -> Total Faculty: {analytics.total_faculty}, Participating Faculty: {analytics.total_faculty_participation}, "
        f"Approved FDPs: {analytics.total_approved_fdps}, Total Hours: {analytics.total_training_hours}\n"
        f"Departments: {dept_summary}\nCategories: {cat_summary}\n\n"
        f"Retrieved Records:\n{context_block}\n\n"
        "Summarize: 1) Department-level development trends, 2) Popular FDP categories, "
        "3) Participation gaps, 4) Faculty development patterns, 5) Suggestions for future FDP planning."
    )

    ai_source = "rag_structured_fallback"
    used_model = None
    used_fallback = True
    generation_status = "fallback"
    model_error: str | None = None
    summary_text = ""

    if use_groq and chunks:
        groq_out, model_error = _call_groq_rag(system_prompt, user_prompt)
        if groq_out:
            summary_text = groq_out
            ai_source = "groq_rag"
            used_model = get_settings().resolved_groq_model
            used_fallback = False
            generation_status = "generated"
            model_error = None
    elif use_groq and not chunks:
        model_error = "No institutional vector chunks retrieved from ChromaDB."
    else:
        model_error = "Groq generation disabled for request; grounded retrieval fallback used."

    if not summary_text:
        zero_fac_count = max(0, analytics.total_faculty - analytics.total_faculty_participation)
        citations = ", ".join(dict.fromkeys(c.citation for c in chunks[:8])) or "none"
        summary_text = "\n".join(
            [
                f"1. Department-Level Trends: {dept_summary}.",
                f"2. Popular FDP Categories: {cat_summary}.",
                f"3. Participation Gaps: {zero_fac_count} of {analytics.total_faculty} faculty member(s) have zero approved FDP records in {analytics.resolved_period.period_label}.",
                f"4. Faculty Development Patterns: Overall average is {analytics.avg_fdps_per_faculty} FDP(s) and {analytics.avg_hours_per_faculty} hours per faculty member.",
                f"5. Planning Recommendations: Prioritize targeted workshops/certifications in departments with lower average hours and encourage certificate uploads. (Grounded Sources: {citations})",
            ]
        )

    return RagSummaryResponse(
        faculty_id=None,
        scope=f"{analytics.selected_department or 'College-Wide'} ({analytics.resolved_period.period_label})",
        query=query,
        embedding_model=embedding_model,
        ai_source=ai_source,
        groq_model=used_model,
        used_fallback=used_fallback,
        generation_status=generation_status,
        model_error=model_error,
        chunk_count_retrieved=len(chunks),
        retrieved_sources=chunks,
        summary_text=summary_text,
    )
