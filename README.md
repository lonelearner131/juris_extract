# JurisExtract — Strategic Judicial Directive Extraction & Automated Action Plan Framework

**JurisExtract** converts digital and scanned Indian court judgments (PDFs) into verified, department-wise compliance action plans with verbatim page-level source highlighting, mandatory Human-in-the-Loop (HITL) Nodal Officer verification, and localization across all **22 Scheduled Languages of India**.

---

## System Architecture

```text
+-----------------------------------------------------------------------------+
|                    Next.js App Router UI (Cloudflare System)                |
|  [/] Overview  ·  [/upload] Workbench  ·  [/review] HITL  ·  [/dashboard]   |
+-----------------------------------------------------------------------------+
                                      |
                                      v
+-----------------------------------------------------------------------------+
|                    Dual-Mode Next.js API Layer (/api/*)                     |
|   If BACKEND_API_URL is set -> Proxies to FastAPI (backend/)                |
|   If unset (Vercel)         -> Runs Serverless TS Pipeline                  |
+-----------------------------------------------------------------------------+
        |                                                     |
        v (FastAPI Mode)                                      v (Vercel Serverless)
+-------------------------------+                     +-------------------------------+
| 1. PyMuPDF + Tesseract OCR    |                     | 1. unpdf + Gemini Vision OCR  |
| 2. ChromaDB (200w / 30 ovlp)  |                     | 2. TF-IDF / Cosine 3-Query RAG|
| 3. Structured LLM             |                     | 3. Structured LLM             |
|    (Gemini Primary / Groq FB) |                     |    (Gemini Primary / Groq FB) |
+-------------------------------+                     +-------------------------------+
        |                                                     |
        +--------------------------+--------------------------+
                                   v
+-----------------------------------------------------------------------------+
|               PostgreSQL (cases · action_items · translations_cache)        |
|   [pending_review] ---> HITL Verification Gateway ---> [verified] ONLY      |
+-----------------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------------+
|    22 Scheduled Indian Languages (Sarvam AI -> Gemini Fallback + Cache)     |
+-----------------------------------------------------------------------------+
```

---

## Key Capabilities

1. **Hybrid Document Ingestion & Page-Indexed OCR:**
   - **FastAPI Backend (`backend/document_processor.py`):** Digital extraction via `PyMuPDF` (`fitz`) preserving exact 1-indexed page numbers, with automatic 2x DPI `Tesseract OCR` (`pytesseract`) fallback for scanned PDFs.
   - **Vercel Serverless (`src/lib/pdf-processor.ts`):** Uses `unpdf` for digital text and passes raw PDF buffers directly to Gemini Vision (`inlineData`, `application/pdf`) for page-marked OCR on scanned judgments.
2. **Multi-Query RAG (`backend/rag_engine.py`, `src/lib/rag.ts`):**
   - Chunks pages into 200-word segments with 30-word overlap and `[Page N]` metadata (`{"page_number": int, "chunk_index": int}` in ChromaDB).
   - Executes 3 targeted semantic searches (directives/orders, timelines/limitation periods, responsible departments/nodal officers) and deduplicates retrieved chunks.
3. **Structured LLM Extraction (Gemini Primary / Groq Fallback):**
   - Primary extraction via **Google Gemini** (`gemini-2.5-flash` with strict JSON schema / `instructor` Pydantic validation), with automatic fallback to **Groq Llama-3** (`llama-3.3-70b-versatile`) if configured.
4. **Explainable AI — Source Highlight Engine (`src/components/PdfHighlightViewer.tsx`):**
   - Client-side `pdfjs-dist` viewer jumps to `page_number`, locates `verbatim_source_quote` via normalized & fuzzy sliding-window matching, and renders amber-orange highlights (`rgba(243, 128, 32, 0.30)` with `#F38020` left indicator).
5. **Human-in-the-Loop (HITL) Verification Gateway (`/review/[caseId]`):**
   - Every upload enters PostgreSQL with `status = 'pending_review'`.
   - The Executive Dashboard strictly queries `WHERE a.status = 'verified' AND c.status = 'verified'`—guaranteeing **0% unverified data leakage**.
6. **22 Scheduled Indian Languages Localization:**
   - Supports all 22 Scheduled Languages (`as-IN` through `ur-IN`) plus English (`en-IN`) using **Sarvam AI** (`sarvam-translate:v1`), automatic **Gemini** fallback, and PostgreSQL `translations_cache` persistence.

---

## Repository Structure

```text
juris_extract/
├── src/
│   ├── app/
│   │   ├── page.tsx                  # Architecture Overview
│   │   ├── upload/page.tsx           # PDF Ingestion Workbench & Pipeline Stepper
│   │   ├── review/page.tsx           # HITL Verification Queue
│   │   ├── review/[caseId]/page.tsx  # Split-Pane PDF Highlight + Inline Editor
│   │   ├── dashboard/page.tsx        # Verified Executive Dashboard & Export
│   │   └── api/                      # Dual-mode Next.js API routes
│   ├── components/                   # AppShell, PdfHighlightViewer, SourceInspectorDrawer
│   └── lib/                          # db.ts, pdf-processor.ts, rag.ts, llm-extractor.ts, translator.ts
├── backend/
│   ├── main.py                       # FastAPI server with lifespan DB init & CORS
│   ├── db.py                         # Idempotent PostgreSQL schema & migrations
│   ├── document_processor.py         # PyMuPDF + Tesseract page-indexed extractor
│   ├── rag_engine.py                 # ChromaDB persistent vector store & 3-query RAG
│   ├── llm_extractor.py              # Gemini structured extractor + Groq fallback
│   ├── languages.py                  # 22 Scheduled Languages catalog
│   ├── requirements.txt
│   └── Dockerfile
├── scripts/copy-pdf-worker.mjs       # Stages pdf.worker.min.mjs into public/
├── .env.example
└── package.json
```

---

## Environment Variables

Copy `.env.example` to `.env.local` (for Next.js) or `.env` (for Python):

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | Yes | PostgreSQL connection string (Neon / Supabase / Local) |
| `GEMINI_API_KEY` | Yes | Primary structured extraction, Vision OCR, and translation fallback |
| `SARVAM_API_KEY` | Recommended | Sarvam AI `sarvam-translate:v1` for Scheduled Indian Languages |
| `GROQ_API_KEY` | Optional | Secondary LLM fallback (`llama-3.3-70b-versatile`) |
| `BACKEND_API_URL` | Optional | FastAPI URL (leave unset for standalone Vercel serverless mode) |
| `BLOB_READ_WRITE_TOKEN` | Optional | Vercel Blob token for PDFs > 4 MB on Vercel |
| `ALLOWED_ORIGINS` | FastAPI | Comma-separated CORS origins (default `http://localhost:3000`) |

---

## Local Development & Deployment

### 1. Run Frontend (Standalone Vercel Serverless Mode)

```bash
npm install
npm run dev
```

### 2. Optional: Run Python FastAPI Backend (`backend/`)

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Set `BACKEND_API_URL=http://127.0.0.1:8000` in `.env.local` to route Next.js API calls through the FastAPI + PyMuPDF + Tesseract + ChromaDB pipeline.

### 3. Deploy to Vercel

1. Push the repository to GitHub and import it in Vercel (Root Directory `.` — auto-detected as Next.js).
2. Add `DATABASE_URL`, `GEMINI_API_KEY`, and `SARVAM_API_KEY` (plus optional `GROQ_API_KEY` / `BACKEND_API_URL` / `BLOB_READ_WRITE_TOKEN`) in **Project Settings -> Environment Variables**.
3. Deploy.
