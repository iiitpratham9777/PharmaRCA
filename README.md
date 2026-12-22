# PharmaRCA AI — Evidence-Grounded RCA & CAPA Assistant

React + Redux · FastAPI · LangGraph · Groq · PostgreSQL (MySQL also supported)

Keep this project **local / access-controlled**. Do not push it, the videos or samples to any public repository.

## Run it (3 terminals)

```bash
# 1. Database
docker compose up -d                       # PostgreSQL on :5432 (or point DATABASE_URL at MySQL)

# 2. Backend
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                       # paste your GROQ_API_KEY from console.groq.com
uvicorn app.main:app --reload --port 8000  # tables are created on startup

# 3. Frontend
cd frontend
npm install && npm run dev                 # http://localhost:5173
```

Tests (Groq stubbed, everything else real): `cd backend && python -m pytest -q tests`

## Workflow

1. **New investigation**: paste text, paste an email, or upload a PDF → *Extract with AI*.
2. `POST /ingest` pulls text (pypdf, optional OCR) → `POST /rca/extract` runs the LangGraph `extract_fields → validate_fields` nodes.
3. The form is filled from the structured response (Redux `extractFromSource.fulfilled`). Each field carries provenance: *AI extracted / Needs review / Not provided / Edited by you*.
4. **Generate RCA** (`analyze_causes`), **Find evidence gaps** (`find_evidence_gaps`), **Generate CAPA** (`recommend_capa`).
5. Reviewer edits, accepts/rejects causes, marks confirmed, edits CAPA, then **Save draft / Submit for review / Mark as reviewed**.
6. Everything is stored in the database; the review history logs AI suggestions and human changes separately.

LangGraph: `START → extract_fields → validate_fields → analyze_causes → find_evidence_gaps → recommend_capa → END`.
Each endpoint enters the graph at its stage (the `full` stage runs the whole chain). Human review is deliberately outside the graph, in the UI.

## Safety rules enforced in code (not only in prompts)

- Missing values become `Not provided`; a batch reference not found verbatim in the source is cleared (`validate_fields`).
- Every AI cause is forced to `Unverified` or `Partially supported`, `confirmed=false`, `decision=pending`. Only the UI can change these.
- AI CAPAs are always `Proposed`, owner is a role, no due date. Corrective/preventive actions on unverified causes are phrased "If confirmed (…)".
- The AI cannot release a batch, set disposition or complete an action. API key lives only in `backend/.env`.

## API

`GET /api/v1/health` · `POST /ingest` · `POST /rca/extract` · `POST /rca/analyze` · `POST /rca/evidence-gaps` · `POST /capa/generate` ·
`POST|GET /investigations` · `GET|PUT /investigations/{id}` · `GET /dashboard` · `GET /capas`  (docs at `/docs`)

## Demo script (Video 1)
Dashboard → *New investigation* → *Use sample incident* → Extract → show provenance markers → edit one field → Generate RCA → Potential causes (Accept one, leave one undecided) → Find evidence gaps → Generate CAPA → Save draft → refresh browser → History → reopen record → Review history tab.

## Technical walkthrough order (Video 2)
`frontend/src/slices.js` (state + thunks) → `api.js` → `backend/app/main.py` → `ingest.py` → `llm.py` + `prompts.py` → `graph.py` → `service.py` + `models.py` → trace one *Extract* click end to end.

## Known limits
OCR needs `pytesseract` + `pdf2image` + system Tesseract/Poppler. Model output quality depends on the Groq model (default `llama-3.3-70b-versatile`; check availability/rate limits). Not validated for GxP use; outputs are drafts for qualified review.
