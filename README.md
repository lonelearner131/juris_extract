# JurisExtract Karnataka — Judicial Compliance & Directive Monitoring Portal

**JurisExtract Karnataka** is a role-based **Government of Karnataka (ಕರ್ನಾಟಕ ಸರ್ಕಾರ)** portal that extracts compliance directives from digital and scanned court judgments (PDFs), routes them through mandatory **State Nodal Officer** scrutiny with page-level PDF source highlighting, and publishes verified tasks to dedicated **Karnataka Department Dashboards** with Kannada and Scheduled Indian Language localization.

---

## Portal Overview & Role Separation

- **Portal Home & Officer Sign-In (`/`)**: Official Government of Karnataka GIGW-styled login gateway with separate sign-in tabs for **State Nodal Officer** and **Department Officers**, plus an expandable Demo Credentials Directory.
- **State Nodal Officer Dashboard (`/nodal`)**: Cross-department command center showing verified directive KPIs, pending scrutiny counts, a clickable 10-department compliance matrix, multi-filter search, CSV/JSON export, and certified PDF quote inspection.
- **Court Order Intake (`/upload`)**: Uploads digital or scanned court order PDFs into the Nodal Scrutiny Queue (`pending_review`).
- **Nodal Scrutiny & Verification Workbench (`/review` & `/review/[caseId]`)**: Split-pane PDF Source Highlight viewer alongside an editable verification panel where the State Nodal Officer verifies directives and routes them to Karnataka departments before publication.
- **Department Officer Dashboard (`/department`)**: Strictly scoped to the logged-in department. Officers can inspect verified court orders and update compliance execution status (`Pending Action`, `In Progress`, `Complied`, `Appeal Initiated`) with official remarks and G.O./File Reference numbers—syncing live back to `/nodal`.

---

## Scalable Department Registry & Demo Credentials

All Nodal Officer and Karnataka Department accounts, aliases, and demo credentials live in a single JSON registry: [`src/config/departments.json`](src/config/departments.json).

### Included Demo Credentials

| Role / Code | Department / Office | Demo User ID | Password |
| :--- | :--- | :--- | :--- |
| **NODAL** | State Nodal Officer (Judicial Compliance Cell) | `nodal.officer@karnataka.gov.in` | `KarNodal@2026` |
| `HOME` | Home Department (Police, Prisons & Law & Order) | `dept.home@karnataka.gov.in` | `KarDept@2026` |
| `REV` | Revenue Department (Land Records, Muzrai & Disaster Mgmt) | `dept.revenue@karnataka.gov.in` | `KarDept@2026` |
| `PWD` | Public Works Department (PWD) | `dept.pwd@karnataka.gov.in` | `KarDept@2026` |
| `HFW` | Health & Family Welfare Department | `dept.health@karnataka.gov.in` | `KarDept@2026` |
| `EDU` | Education Department (School & Higher Education) | `dept.education@karnataka.gov.in` | `KarDept@2026` |
| `FEE` | Forest, Ecology & Environment Department | `dept.forest@karnataka.gov.in` | `KarDept@2026` |
| `UDD` | Urban Development Department (BBMP / BDA / Municipal) | `dept.urban@karnataka.gov.in` | `KarDept@2026` |
| `FIN` | Finance & Commercial Taxes Department | `dept.finance@karnataka.gov.in` | `KarDept@2026` |
| `DPAR` | Personnel & Admin Reforms (DPAR) | `dept.dpar@karnataka.gov.in` | `KarDept@2026` |
| `SWD` | Social Welfare & WCD Department | `dept.welfare@karnataka.gov.in` | `KarDept@2026` |

### Adding a New Department Encountered in a Judgment

To onboard a new department, append one entry to the `departments` array in [`src/config/departments.json`](src/config/departments.json):

```json
{
  "id": "transport",
  "name": "Transport & Road Safety Department",
  "fullName": "Transport & Road Safety Department",
  "shortCode": "TRANS",
  "aliases": ["transport", "rto", "ksrtc", "bmtc", "motor vehicles"],
  "officerName": "Shri R. K. Verma, IAS",
  "designation": "Commissioner for Transport & Road Safety",
  "username": "dept.transport@karnataka.gov.in",
  "password": "KarDept@2026"
}
```

The login selector, demo credentials table, Nodal Officer department matrix, automatic judgment routing (`resolveDepartmentId`), and scoped `/department` dashboard all pick up new entries automatically—no database migration or extra page files required.

---

## Key Capabilities

1. **Hybrid Document Ingestion & Page-Indexed OCR:**
   - **FastAPI Backend (`backend/document_processor.py`):** Digital extraction via `PyMuPDF` preserving 1-indexed page numbers, with automatic 2x DPI `Tesseract OCR` fallback for scanned PDFs.
   - **Next.js Route Pipeline (`src/lib/pdf-processor.ts`):** Uses `unpdf` for digital PDFs with Gemini Vision fallback on scanned documents.
2. **Multi-Query RAG & Structured Extraction:**
   - Chunks pages into 200-word segments with 30-word overlap and runs targeted searches for directives, timelines, and responsible Karnataka departments, outputting schema-validated JSON with verbatim quotes and page numbers.
3. **PDF Source Highlight Engine (`src/components/PdfHighlightViewer.tsx`):**
   - Client-side `pdfjs-dist` viewer jumps to `page_number` and highlights `verbatim_source_quote` via normalized and fuzzy sliding-window matching.
4. **Role-Protected HITL Workflow & Compliance Tracking:**
   - Signed HTTP-only `juris_session` cookies (`src/lib/auth.ts`, `src/middleware.ts`) isolate Nodal Officer routes (`/nodal`, `/upload`, `/review/*`) from Department Officer routes (`/department`).
   - Only `status = 'verified'` directives appear on dashboards, and departments report live execution status (`Pending Action`, `In Progress`, `Complied`, `Appeal Initiated`) and remarks.
5. **Kannada & Scheduled Indian Languages Localization:**
   - Supports Kannada (`kn-IN`), English (`en-IN`), and all 22 Scheduled Indian Languages via **Sarvam AI** (`sarvam-translate:v1`) with Gemini fallback and PostgreSQL `translations_cache` persistence.

---

## Repository Structure

```text
juris_extract/
├── src/
│   ├── app/
│   │   ├── page.tsx                              # Govt. of Karnataka Portal Home & Sign-In Gateway
│   │   ├── nodal/page.tsx                        # State Nodal Officer Compliance Command Dashboard
│   │   ├── department/page.tsx                   # Scoped Karnataka Department Officer Dashboard
│   │   ├── dashboard/page.tsx                    # Role-aware redirect (/nodal or /department)
│   │   ├── upload/page.tsx                       # Court Order Intake & Digitization
│   │   ├── review/page.tsx                       # Nodal Officer Scrutiny Queue
│   │   ├── review/[caseId]/page.tsx              # Split-Pane PDF Highlight + Department Routing
│   │   └── api/
│   │       ├── auth/{login,logout,session}/      # Signed cookie auth endpoints
│   │       ├── directives/[id]/compliance/       # Department compliance status & remarks API
│   │       ├── cases/, upload-judgment/, verify-case/, dashboard-data/, translate/, health/
│   ├── components/                               # AppShell, GovEmblem, PdfHighlightViewer, SourceInspectorDrawer, StatusBadge
│   ├── config/departments.json                   # Scalable Nodal & Karnataka Department registry + credentials
│   ├── lib/                                      # auth.ts, departments.ts, db.ts, pdf-processor.ts, rag.ts, llm-extractor.ts, translator.ts
│   └── middleware.ts                             # Role-based route guards
├── backend/
│   ├── main.py                                   # FastAPI server with department routing & compliance endpoints
│   ├── db.py                                     # Idempotent PostgreSQL schema & migrations
│   ├── document_processor.py                     # PyMuPDF + Tesseract page-indexed extractor
│   ├── rag_engine.py                             # ChromaDB persistent vector store & 3-query RAG
│   ├── llm_extractor.py                          # Structured extractor tailored for Karnataka departments
│   ├── languages.py                              # Scheduled Languages catalog
│   ├── requirements.txt
│   └── Dockerfile
├── scripts/copy-pdf-worker.mjs                   # Stages pdf.worker.min.mjs into public/
├── .env.example
└── package.json
```

---

## Environment Variables

Copy `.env.example` to `.env.local` (for Next.js) or `.env` (for Python):

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `GEMINI_API_KEY` | Yes | Structured extraction, Vision OCR, and translation fallback |
| `SARVAM_API_KEY` | Recommended | Sarvam AI `sarvam-translate:v1` for Kannada & Scheduled Indian Languages |
| `AUTH_SECRET` | Recommended | Secret key for signing `juris_session` HTTP-only cookies |
| `BACKEND_API_URL` | Optional | FastAPI URL (leave unset to run the built-in Next.js API pipeline) |
| `BLOB_READ_WRITE_TOKEN` | Optional | Blob storage token for large PDF persistence |
| `ALLOWED_ORIGINS` | FastAPI | Comma-separated CORS origins (default `http://localhost:3000`) |

---

## Local Development

### 1. Run the Frontend & Built-in APIs

```bash
npm install
npm run dev
```

Open `http://localhost:3000` and sign in using the **Demo Login Credentials Directory** on the Portal Home page.

### 2. Optional: Run the Python FastAPI Backend (`backend/`)

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Set `BACKEND_API_URL=http://127.0.0.1:8000` in `.env.local` to route extraction, case management, and compliance API calls through the FastAPI backend.
