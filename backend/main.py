from contextlib import asynccontextmanager
import hashlib
import json
import os
import re
import time
import uuid
from typing import Any, Dict, List, Literal, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sarvamai import SarvamAI

from db import get_db_connection, get_dict_cursor, init_db
from document_processor import chunk_pages, extract_pages_from_pdf
from languages import SCHEDULED_LANGUAGES
from llm_extractor import extract_action_plan_with_meta, translate_batch_with_llm
from rag_engine import build_vector_store, multi_query_search

load_dotenv()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(title="JurisExtract API", lifespan=lifespan)

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

raw_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000",
)
allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def sanitize_filename(filename: str) -> str:
    base = os.path.basename(filename or "judgment.pdf")
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    return cleaned or "judgment.pdf"


def make_cache_key(item_id: Optional[int], target_language: str, text: str) -> str:
    text_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()[:24]
    prefix = str(item_id) if item_id is not None else "raw"
    return f"{prefix}:{target_language}:{text_hash}"


def load_departments_registry() -> List[Dict[str, Any]]:
    candidates = [
        os.path.join(os.path.dirname(__file__), "..", "src", "config", "departments.json"),
        os.path.join(os.path.dirname(__file__), "departments.json"),
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                with open(path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    return data.get("departments", [])
            except Exception:
                return []
    return []


def resolve_department_id(raw_department: Optional[str]) -> str:
    raw = (raw_department or "").strip().lower()
    if not raw or raw in ("unspecified", "other"):
        return "unassigned"
    depts = load_departments_registry()
    for dept in depts:
        if raw in (
            str(dept.get("id", "")).lower(),
            str(dept.get("name", "")).lower(),
            str(dept.get("fullName", "")).lower(),
            str(dept.get("shortCode", "")).lower(),
        ):
            return str(dept["id"])
    for dept in depts:
        name_lower = str(dept.get("name", "")).lower()
        if name_lower and name_lower in raw:
            return str(dept["id"])
        for alias in dept.get("aliases", []):
            clean_alias = str(alias).strip().lower()
            if not clean_alias:
                continue
            if len(clean_alias) <= 4:
                if re.search(rf"\b{re.escape(clean_alias)}\b", raw, re.IGNORECASE):
                    return str(dept["id"])
            elif clean_alias in raw:
                return str(dept["id"])
    return "unassigned"


@app.post("/upload-judgment/")
async def upload_judgment(file: UploadFile = File(...)):
    started = time.perf_counter()
    case_id = str(uuid.uuid4())
    safe_name = sanitize_filename(file.filename or "judgment.pdf")
    if not safe_name.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")

    storage_key = f"{case_id}_{safe_name}"
    temp_file_path = os.path.join(UPLOAD_DIR, storage_key)

    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise HTTPException(status_code=400, detail="Uploaded PDF file is empty.")

    with open(temp_file_path, "wb") as buffer:
        buffer.write(pdf_bytes)

    try:
        pages, ocr_used = extract_pages_from_pdf(temp_file_path)
        chunks = chunk_pages(pages, chunk_size_words=200, overlap_words=30)
        if not chunks:
            raise HTTPException(
                status_code=422,
                detail="No readable text could be extracted from this PDF.",
            )

        safe_collection_name = f"case_{case_id.replace('-', '')}"
        collection = build_vector_store(chunks, collection_name=safe_collection_name)
        context, chunks_retrieved = multi_query_search(collection, top_k=3)

        action_plan, llm_provider = extract_action_plan_with_meta(context)
        duration_ms = int((time.perf_counter() - started) * 1000)

        inserted_items: List[Dict[str, Any]] = []
        conn = get_db_connection()
        try:
            with get_dict_cursor(conn) as cursor:
                cursor.execute(
                    """
                    INSERT INTO cases (
                        id, filename, storage_key, pdf_data,
                        case_title, date_of_order, parties_involved, summary,
                        status, ocr_used, chunks_retrieved, processing_ms, llm_provider
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'pending_review', %s, %s, %s, %s)
                    """,
                    (
                        case_id,
                        safe_name,
                        storage_key,
                        pdf_bytes,
                        action_plan.case_title,
                        action_plan.date_of_order,
                        action_plan.parties_involved,
                        action_plan.case_summary,
                        ocr_used,
                        chunks_retrieved,
                        duration_ms,
                        llm_provider,
                    ),
                )

                for item in action_plan.action_items:
                    dept_id = resolve_department_id(item.responsible_department)
                    cursor.execute(
                        """
                        INSERT INTO action_items (
                            case_id, action_type, compliance_action, responsible_department, department_id,
                            timeline_days, confidence_score, verbatim_source_quote, page_number, status
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending_review')
                        RETURNING id, case_id, action_type, compliance_action, responsible_department, department_id,
                                  timeline_days, confidence_score, verbatim_source_quote, page_number, status,
                                  execution_status, department_remarks, compliance_updated_at
                        """,
                        (
                            case_id,
                            item.action_type,
                            item.compliance_action,
                            item.responsible_department,
                            dept_id,
                            item.timeline_days,
                            item.confidence_score,
                            item.verbatim_source_quote,
                            item.page_number,
                        ),
                    )
                    inserted_items.append(dict(cursor.fetchone()))
            conn.commit()
        finally:
            conn.close()

        return {
            "status": "success",
            "case_id": case_id,
            "filename": safe_name,
            "storage_key": storage_key,
            "telemetry": {
                "ocr_used": ocr_used,
                "chunks_retrieved": chunks_retrieved,
                "total_chunks": len(chunks),
                "total_pages": len(pages),
                "duration_ms": duration_ms,
                "provider": llm_provider,
            },
            "data": {
                **action_plan.model_dump(),
                "action_items": inserted_items,
            },
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/cases")
def list_cases(
    status: Literal["pending_review", "verified", "rejected", "all"] = Query("all")
):
    conn = get_db_connection()
    try:
        with get_dict_cursor(conn) as cursor:
            where_clause = "" if status == "all" else "WHERE c.status = %s"
            params = () if status == "all" else (status,)
            cursor.execute(
                f"""
                SELECT
                    c.id, c.filename, c.case_title, c.date_of_order, c.parties_involved,
                    c.summary, c.status, c.ocr_used, c.chunks_retrieved, c.processing_ms,
                    c.llm_provider, c.created_at, c.verified_at,
                    COUNT(a.id)::int AS item_count
                FROM cases c
                LEFT JOIN action_items a ON a.case_id = c.id
                {where_clause}
                GROUP BY c.id
                ORDER BY c.created_at DESC NULLS LAST
                """,
                params,
            )
            rows = [dict(r) for r in cursor.fetchall()]
        return {"status": "success", "cases": rows}
    finally:
        conn.close()


@app.get("/cases/{case_id}")
def get_case(case_id: str):
    conn = get_db_connection()
    try:
        with get_dict_cursor(conn) as cursor:
            cursor.execute(
                """
                SELECT
                    id, filename, storage_key, case_title, date_of_order, parties_involved,
                    summary, status, ocr_used, chunks_retrieved, processing_ms, llm_provider,
                    created_at, verified_at
                FROM cases
                WHERE id = %s
                """,
                (case_id,),
            )
            case_row = cursor.fetchone()
            if not case_row:
                raise HTTPException(status_code=404, detail="Case not found.")

            cursor.execute(
                """
                SELECT
                    id, case_id, action_type, compliance_action, responsible_department, department_id,
                    timeline_days, confidence_score, verbatim_source_quote, page_number, status,
                    execution_status, department_remarks, compliance_updated_at, verified_by, updated_at
                FROM action_items
                WHERE case_id = %s
                ORDER BY page_number ASC, id ASC
                """,
                (case_id,),
            )
            items = [dict(r) for r in cursor.fetchall()]

        return {
            "status": "success",
            "case": dict(case_row),
            "action_items": items,
        }
    finally:
        conn.close()


@app.delete("/cases/{case_id}")
def delete_case(case_id: str):
    conn = get_db_connection()
    try:
        with get_dict_cursor(conn) as cursor:
            cursor.execute(
                "DELETE FROM cases WHERE id = %s RETURNING storage_key",
                (case_id,),
            )
            deleted = cursor.fetchone()
            if not deleted:
                raise HTTPException(status_code=404, detail="Case not found.")
            storage_key = deleted.get("storage_key")
        conn.commit()
    finally:
        conn.close()

    if storage_key:
        file_path = os.path.join(UPLOAD_DIR, storage_key)
        if os.path.exists(file_path):
            try:
                os.remove(file_path)
            except OSError:
                pass

    return {"status": "success", "deleted_case_id": case_id}


@app.get("/cases/{case_id}/pdf")
def get_case_pdf(case_id: str):
    conn = get_db_connection()
    try:
        with get_dict_cursor(conn) as cursor:
            cursor.execute(
                "SELECT filename, storage_key, pdf_data FROM cases WHERE id = %s",
                (case_id,),
            )
            row = cursor.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Case not found.")
    finally:
        conn.close()

    pdf_bytes = bytes(row["pdf_data"]) if row.get("pdf_data") is not None else None
    if not pdf_bytes and row.get("storage_key"):
        disk_path = os.path.join(UPLOAD_DIR, row["storage_key"])
        if os.path.exists(disk_path):
            with open(disk_path, "rb") as f:
                pdf_bytes = f.read()

    if not pdf_bytes:
        raise HTTPException(status_code=404, detail="PDF binary not found for this case.")

    filename = row.get("filename") or "judgment.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Cache-Control": "private, max-age=3600",
        },
    )


class VerifyCaseMetadata(BaseModel):
    case_title: Optional[str] = None
    date_of_order: Optional[str] = None
    parties_involved: Optional[str] = None
    summary: Optional[str] = None


class VerifyPayload(BaseModel):
    action: Literal["verify", "reject"] = "verify"
    verified_by: Optional[str] = None
    metadata: Optional[VerifyCaseMetadata] = None
    final_items: List[Dict[str, Any]] = []


@app.post("/verify-case/{case_id}")
async def verify_case(case_id: str, payload: VerifyPayload):
    """Syncs human-reviewed metadata & action items, or marks a case rejected."""
    target_status = "verified" if payload.action == "verify" else "rejected"
    conn = get_db_connection()
    try:
        with get_dict_cursor(conn) as cursor:
            cursor.execute("SELECT id FROM cases WHERE id = %s", (case_id,))
            if not cursor.fetchone():
                raise HTTPException(status_code=404, detail="Case not found.")

            meta = payload.metadata
            cursor.execute(
                """
                UPDATE cases
                SET
                    status = %s,
                    case_title = COALESCE(%s, case_title),
                    date_of_order = COALESCE(%s, date_of_order),
                    parties_involved = COALESCE(%s, parties_involved),
                    summary = COALESCE(%s, summary),
                    verified_at = CASE WHEN %s = 'verified' THEN NOW() ELSE NULL END
                WHERE id = %s
                """,
                (
                    target_status,
                    meta.case_title if meta else None,
                    meta.date_of_order if meta else None,
                    meta.parties_involved if meta else None,
                    meta.summary if meta else None,
                    target_status,
                    case_id,
                ),
            )

            cursor.execute("DELETE FROM action_items WHERE case_id = %s", (case_id,))

            if target_status == "verified":
                for item in payload.final_items:
                    page_num = int(item.get("page_number") or 1)
                    conf = int(item.get("confidence_score") if item.get("confidence_score") is not None else 100)
                    raw_dept = item.get("responsible_department") or "Unspecified"
                    dept_id = item.get("department_id")
                    if not dept_id or dept_id == "auto":
                        dept_id = resolve_department_id(raw_dept)
                    cursor.execute(
                        """
                        INSERT INTO action_items (
                            case_id, action_type, compliance_action, responsible_department, department_id,
                            timeline_days, confidence_score, verbatim_source_quote, page_number, status,
                            execution_status, department_remarks, verified_by, updated_at
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'verified', %s, %s, %s, NOW())
                        """,
                        (
                            case_id,
                            item.get("action_type") or "Compliance",
                            item.get("compliance_action") or "",
                            raw_dept,
                            dept_id,
                            item.get("timeline_days") or "Statutory Period",
                            max(0, min(100, conf)),
                            item.get("verbatim_source_quote") or "",
                            max(1, page_num),
                            item.get("execution_status") or "Pending Action",
                            item.get("department_remarks") or "",
                            payload.verified_by or "nodal.officer@karnataka.gov.in",
                        ),
                    )
        conn.commit()
        return {"status": "success", "case_id": case_id, "case_status": target_status}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        conn.close()


@app.get("/api/dashboard-data/")
def get_dashboard_data():
    """Fetches strictly verified action items for the Executive Dashboard."""
    conn = get_db_connection()
    try:
        with get_dict_cursor(conn) as cursor:
            cursor.execute(
                """
                SELECT
                    a.id, a.case_id, a.action_type, a.compliance_action, a.responsible_department,
                    a.department_id, a.timeline_days, a.confidence_score, a.verbatim_source_quote,
                    a.page_number, a.status, a.execution_status, a.department_remarks,
                    a.compliance_updated_at, a.verified_by,
                    c.filename, c.case_title, c.date_of_order, c.parties_involved, c.verified_at
                FROM action_items a
                JOIN cases c ON a.case_id = c.id
                WHERE a.status = 'verified' AND c.status = 'verified'
                ORDER BY c.verified_at DESC NULLS LAST, a.page_number ASC, a.id ASC
                """
            )
            items = [dict(r) for r in cursor.fetchall()]

            cursor.execute(
                "SELECT COUNT(*)::int AS pending_count FROM cases WHERE status = 'pending_review'"
            )
            pending_count = cursor.fetchone()["pending_count"]

        return {
            "status": "success",
            "data": items,
            "meta": {
                "pending_review_cases": pending_count,
                "verified_items_count": len(items),
            },
        }
    finally:
        conn.close()


class ComplianceUpdatePayload(BaseModel):
    execution_status: Literal[
        "Pending Action",
        "In Progress",
        "Complied",
        "Appeal Initiated",
    ]
    department_remarks: str = ""
    actor_role: Optional[str] = None
    actor_department_id: Optional[str] = None


@app.patch("/api/directives/{item_id}/compliance")
def update_directive_compliance(item_id: int, payload: ComplianceUpdatePayload):
    conn = get_db_connection()
    try:
        with get_dict_cursor(conn) as cursor:
            cursor.execute(
                "SELECT id, department_id, responsible_department, status FROM action_items WHERE id = %s",
                (item_id,),
            )
            row = cursor.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Directive not found.")
            if row["status"] != "verified":
                raise HTTPException(
                    status_code=400,
                    detail="Only verified directives can have departmental compliance updated.",
                )

            effective_dept = row.get("department_id")
            if not effective_dept or effective_dept == "unassigned":
                effective_dept = resolve_department_id(row.get("responsible_department"))

            if (
                payload.actor_role == "department"
                and payload.actor_department_id
                and effective_dept != payload.actor_department_id
            ):
                raise HTTPException(
                    status_code=403,
                    detail="You can only update directives assigned to your department.",
                )

            cursor.execute(
                """
                UPDATE action_items
                SET
                    execution_status = %s,
                    department_remarks = %s,
                    department_id = COALESCE(NULLIF(department_id, 'unassigned'), %s),
                    compliance_updated_at = NOW(),
                    updated_at = NOW()
                WHERE id = %s
                RETURNING id, execution_status, department_remarks, compliance_updated_at, department_id
                """,
                (
                    payload.execution_status,
                    payload.department_remarks.strip(),
                    effective_dept,
                    item_id,
                ),
            )
            updated = dict(cursor.fetchone())
        conn.commit()
        return {"status": "success", "directive": updated}
    finally:
        conn.close()


class TranslateItemInput(BaseModel):
    item_id: Optional[int] = None
    text: str


class TranslateRequest(BaseModel):
    texts: Optional[List[str]] = None
    items: Optional[List[TranslateItemInput]] = None
    target_language: str = "kn-IN"


@app.post("/api/translate/")
def translate_text(payload: TranslateRequest):
    """
    Translates directives into any of the 22 Scheduled Indian Languages (+ en-IN).
    Uses PostgreSQL cache -> Sarvam AI (sarvam-translate:v1) -> Gemini/LLM fallback.
    """
    lang_info = SCHEDULED_LANGUAGES.get(payload.target_language)
    if not lang_info:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported language code: {payload.target_language}",
        )

    entries: List[TranslateItemInput] = []
    if payload.items:
        entries = payload.items
    elif payload.texts:
        entries = [TranslateItemInput(item_id=None, text=t) for t in payload.texts]

    if not entries:
        return {"status": "success", "translations": [], "provider": "none"}

    if payload.target_language == "en-IN":
        return {
            "status": "success",
            "translations": [e.text for e in entries],
            "provider": "source",
        }

    results: List[Optional[str]] = [None] * len(entries)
    keys = [make_cache_key(e.item_id, payload.target_language, e.text) for e in entries]
    providers_used = set()

    # 1. Check PostgreSQL translation cache
    conn = get_db_connection()
    try:
        with get_dict_cursor(conn) as cursor:
            cursor.execute(
                "SELECT cache_key, translated_text, provider FROM translations_cache WHERE cache_key = ANY(%s)",
                (keys,),
            )
            cached_map = {row["cache_key"]: row for row in cursor.fetchall()}
    finally:
        conn.close()

    uncached_indices: List[int] = []
    for idx, key in enumerate(keys):
        if key in cached_map:
            results[idx] = cached_map[key]["translated_text"]
            providers_used.add("cache")
        else:
            uncached_indices.append(idx)

    # 2. Translate uncached items via Sarvam AI first, then Gemini fallback
    if uncached_indices:
        sarvam_key = os.getenv("SARVAM_API_KEY")
        remaining_indices: List[int] = []

        if sarvam_key and lang_info.get("sarvam_supported"):
            client = SarvamAI(api_subscription_key=sarvam_key)
            for idx in uncached_indices:
                source = entries[idx].text
                if not source.strip():
                    results[idx] = source
                    continue
                try:
                    response = client.text.translate(
                        input=source,
                        source_language_code="en-IN",
                        target_language_code=payload.target_language,
                        model="sarvam-translate:v1",
                    )
                    results[idx] = response.translated_text
                    providers_used.add("sarvam-translate:v1")
                except Exception:
                    remaining_indices.append(idx)
        else:
            remaining_indices = uncached_indices

        if remaining_indices:
            batch_texts = [entries[idx].text for idx in remaining_indices]
            translated_batch, llm_provider = translate_batch_with_llm(
                batch_texts,
                str(lang_info["name"]),
                payload.target_language,
            )
            providers_used.add(llm_provider)
            for pos, orig_idx in enumerate(remaining_indices):
                results[orig_idx] = translated_batch[pos]

        # 3. Persist new translations in PostgreSQL cache
        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                for idx in uncached_indices:
                    translated_val = results[idx]
                    if translated_val is None:
                        continue
                    prov = (
                        "sarvam-translate:v1"
                        if idx not in remaining_indices
                        else "llm-fallback"
                    )
                    cursor.execute(
                        """
                        INSERT INTO translations_cache (
                            cache_key, item_id, target_language, source_text, translated_text, provider
                        ) VALUES (%s, %s, %s, %s, %s, %s)
                        ON CONFLICT (cache_key) DO NOTHING
                        """,
                        (
                            keys[idx],
                            entries[idx].item_id,
                            payload.target_language,
                            entries[idx].text,
                            translated_val,
                            prov,
                        ),
                    )
            conn.commit()
        finally:
            conn.close()

    return {
        "status": "success",
        "translations": [r if r is not None else "" for r in results],
        "provider": ", ".join(sorted(providers_used)) or "sarvam-translate:v1",
    }


@app.get("/health")
def health_check():
    return {
        "status": "online",
        "mode": "fastapi",
        "languages_supported": len(SCHEDULED_LANGUAGES),
    }


@app.get("/")
def read_root():
    return {"status": "online", "message": "JurisExtract API is running!"}
