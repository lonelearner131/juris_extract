from contextlib import asynccontextmanager
import os
import re
import uuid
from typing import List, Dict, Any

from dotenv import load_dotenv
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sarvamai import SarvamAI
from sarvamai.core.api_error import ApiError

# Import our pipeline functions
from db import get_db_connection, init_db
from document_processor import extract_text_from_pdf, chunk_text
from rag_engine import build_vector_store, multi_query_search
from llm_extractor import extract_action_plan

# Load environment variables from .env
load_dotenv()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(title="JurisExtract API", lifespan=lifespan)

# --- Create uploads folder and serve it safely ---
UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

# Explicit CORS origins (never wildcard with allow_credentials=True)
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
    """Normalizes uploaded filename to prevent path traversal and collisions."""
    base = os.path.basename(filename or "judgment.pdf")
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    return cleaned or "judgment.pdf"

# --- The Core API Endpoint ---
@app.post("/upload-judgment/")
async def upload_judgment(file: UploadFile = File(...)):
    print(f"Received file: {file.filename}")
    case_id = str(uuid.uuid4())
    safe_name = sanitize_filename(file.filename or "judgment.pdf")
    storage_key = f"{case_id}_{safe_name}"
    temp_file_path = os.path.join(UPLOAD_DIR, storage_key)

    pdf_bytes = await file.read()
    with open(temp_file_path, "wb") as buffer:
        buffer.write(pdf_bytes)

    try:
        print("Extracting text and chunking...")
        raw_text = extract_text_from_pdf(temp_file_path)
        my_chunks = chunk_text(raw_text, chunk_size_words=200, overlap_words=30)

        print("Building local Vector DB and searching...")
        safe_collection_name = f"case_{case_id.replace('-', '')}"

        my_collection = build_vector_store(my_chunks, collection_name=safe_collection_name)
        final_context = multi_query_search(my_collection, top_k=3)

        print("Generating Action Plan...")
        action_plan_json = extract_action_plan(final_context)

        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute(
                    '''
                    INSERT INTO cases (
                        id, filename, storage_key, pdf_data,
                        case_title, date_of_order, parties_involved, summary, status
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'pending_review')
                    ''',
                    (
                        case_id,
                        safe_name,
                        storage_key,
                        pdf_bytes,
                        action_plan_json.case_title,
                        action_plan_json.date_of_order,
                        action_plan_json.parties_involved,
                        action_plan_json.case_summary,
                    ),
                )

                for item in action_plan_json.action_items:
                    cursor.execute(
                        '''
                        INSERT INTO action_items (
                            case_id, action_type, compliance_action, responsible_department,
                            timeline_days, confidence_score, verbatim_source_quote, page_number, status
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'pending_review')
                        ''',
                        (
                            case_id,
                            item.action_type,
                            item.compliance_action,
                            item.responsible_department,
                            item.timeline_days,
                            item.confidence_score,
                            item.verbatim_source_quote,
                            getattr(item, "page_number", 1),
                        ),
                    )
            conn.commit()
        finally:
            conn.close()

        print(f"Successfully processed {safe_name} and saved to DB.")

        return {
            "status": "success",
            "case_id": case_id,
            "filename": safe_name,
            "storage_key": storage_key,
            "data": action_plan_json.model_dump(),
        }

    except Exception as e:
        print(f"Error during processing: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# --- Define the Payload Schema for Verification ---
class VerifyPayload(BaseModel):
    final_items: List[Dict[str, Any]]

# --- The Upgraded Verify Endpoint ---
@app.post("/verify-case/{case_id}")
async def verify_case(case_id: str, payload: VerifyPayload):
    """Syncs the final human-verified items to the database."""
    try:
        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                # 1. Mark the main case as verified
                cursor.execute("UPDATE cases SET status = 'verified' WHERE id = %s", (case_id,))

                # 2. Delete all the old drafted items for this case
                cursor.execute("DELETE FROM action_items WHERE case_id = %s", (case_id,))

                # 3. Re-insert only the ones the user kept
                for item in payload.final_items:
                    cursor.execute('''
                        INSERT INTO action_items 
                        (case_id, action_type, compliance_action, responsible_department, timeline_days, confidence_score, verbatim_source_quote, status) 
                        VALUES (%s, %s, %s, %s, %s, %s, %s, 'verified')
                    ''', (
                        case_id,
                        item.get("action_type"),
                        item.get("compliance_action"),
                        item.get("responsible_department"),
                        item.get("timeline_days"),
                        item.get("confidence_score"),
                        item.get("verbatim_source_quote")
                    ))
            conn.commit()
        finally:
            conn.close()

        return {"status": "success"}
    except Exception as e:
        print(f"Error saving verification: {e}")
        return {"status": "error", "message": str(e)}

# --- Dashboard Fetch Endpoint ---
@app.get("/api/dashboard-data/")
def get_dashboard_data():
    """Fetches all verified action items for the Executive Dashboard."""
    try:
        conn = get_db_connection()
        try:
            with conn.cursor() as cursor:
                # Fetch verified items and join with cases to get the filename
                cursor.execute('''
                    SELECT 
                        a.id, a.action_type, a.compliance_action, a.responsible_department, 
                        a.timeline_days, a.confidence_score, c.filename 
                    FROM action_items a
                    JOIN cases c ON a.case_id = c.id
                    WHERE a.status = 'verified'
                ''')
                rows = cursor.fetchall()
        finally:
            conn.close()

        # Format the SQL rows into a clean flat JSON list for React
        items = []
        for row in rows:
            items.append({
                "id": row[0],
                "action_type": row[1],
                "compliance_action": row[2],
                "responsible_department": row[3],
                "timeline_days": row[4],
                "confidence_score": row[5],
                "filename": row[6]
            })

        return {"status": "success", "data": items}
    except Exception as e:
        print(f"Dashboard Error: {e}")
        return {"status": "error", "message": str(e)}

# --- Define Payload for Translation ---
class TranslateRequest(BaseModel):
    texts: List[str]  # List of English strings to translate
    target_language: str = "kn-IN"

# --- Sarvam AI Translation Proxy Endpoint (SDK Version) ---
@app.post("/api/translate/")
def translate_text(payload: TranslateRequest):
    """
    Securely calls the Sarvam AI SDK to translate administrative text into Kannada.
    """
    sarvam_key = os.getenv("SARVAM_API_KEY")
    if not sarvam_key:
        return {"status": "error", "message": "SARVAM_API_KEY not found in .env"}

    # Initialize the official SDK client
    client = SarvamAI(api_subscription_key=sarvam_key)
    translated_texts = []

    try:
        # Loop through the Action Items and translate them
        for text in payload.texts:
            response = client.text.translate(
                input=text,
                source_language_code="en-IN",
                target_language_code=payload.target_language,
                model="sarvam-translate:v1"  # Their latest enterprise translation model
            )
            translated_texts.append(response.translated_text)

        return {"status": "success", "translations": translated_texts}

    except ApiError as e:
        print(f"Sarvam API Error {e.status_code}: {e.body}")
        return {"status": "error", "message": str(e.body)}
    except Exception as e:
        print(f"System Error: {e}")
        return {"status": "error", "message": str(e)}

# --- Basic Health Check Endpoint ---
@app.get("/")
def read_root():
    return {"status": "online", "message": "JurisExtract API is running!"}