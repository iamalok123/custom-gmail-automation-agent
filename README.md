# Custom Email Agent — Gmail OAuth 2.0 Studio

A personal, production-ready **Mass Custom Email Agent** built with **React + TypeScript + Tailwind CSS + ShadCN UI** on the frontend and **FastAPI (Python 3.12) + MongoDB Atlas** on the backend, following **SOLID**, **DRY**, and **Ports & Adapters** architecture.

---

## Key Capabilities

1. **Mixed Recipient Scenarios in One Studio**
   - **Shared Template + `{{name}}`:** Send identical Subject/Body copy to 20+ recipients while personalizing `{{name}}` (and custom variables like `{{company}}` or `{{role}}`) in both the Subject and Body.
   - **Custom Bulk Paste:** Import CSV, TSV (Excel/Google Sheets), JSON, or pipe-delimited rows (`email | name | subject | body | group`) with inline table editing and per-recipient overrides.
   - **Mixed Batches & Sequential Anti-Spam Pacing:** Combine templated and custom emails in one batch, group recipients by company/tag, and send sequentially with a built-in automatic 6-second interval (`SEND_DELAY_SECONDS=6.0`) between emails.
2. **Zero-Storage PDF & File Attachments**
   - Uploaded PDFs stay strictly in **browser memory** during authoring/preview and stream over `multipart/form-data` into **backend RAM only** for active dispatch.
   - Attachments are validated by magic bytes (`%PDF-`), embedded directly into MIME payloads for Gmail API, and **purged immediately in a `finally:` block** after dispatch. MongoDB stores metadata only (`filename`, `mime_type`, `size_bytes`).
3. **Live Pre-Flight Preview, SSE Progress & History**
   - Inspect every rendered email (`DOMPurify`-sanitized HTML + plain-text fallback) before sending.
   - Monitor live per-recipient progress via Server-Sent Events (SSE), cancel mid-batch, retry failed recipients, and inspect delivery logs + Gmail Message IDs in History.

---

## Separate Environment Structure

Environment files are strictly separated per service (no root `.env` or `.env.example`):
- **Backend:** `backend/.env.example` → `backend/.env` (gitignored)
- **Frontend:** `frontend/.env.example` → `frontend/.env` (gitignored)

---

## Local Development Setup

### 1. MongoDB Atlas Setup (Free Forever M0)
1. Sign in to [MongoDB Atlas](https://www.mongodb.com/atlas) and create a free **M0** cluster.
2. Create a database user (`username` + `password`).
3. Under **Network Access**, allow your local IP (and `0.0.0.0/0` when deploying to Render free tier, since Render free outbound IPs are dynamic).
4. Copy the connection string (`mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`).

### 2. Google Cloud Console Setup (Gmail OAuth 2.0)
1. Create a project in [Google Cloud Console](https://console.cloud.google.com/) and enable **Gmail API**.
2. Configure **OAuth consent screen** (External with your Gmail added under **Test users**, or **Internal** if using Google Workspace) and add scope `https://www.googleapis.com/auth/gmail.send`.
3. Create **OAuth 2.0 Client ID (Web application)**:
   - **Authorized JavaScript origins:**
     - `http://localhost:5173`
     - `https://your-frontend.vercel.app` (after Vercel deploy)
   - **Authorized redirect URIs:**
     - `http://localhost:8000/api/v1/auth/google/callback`
     - `https://your-backend.onrender.com/api/v1/auth/google/callback` (after Render deploy)

### 3. Configure `backend/.env` and `frontend/.env`
- Fill in `ALLOWED_EMAILS`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `MONGODB_URI` in `backend/.env`.
- Keep `frontend/.env` pointing to `VITE_API_BASE_URL=http://localhost:8000` for local development.

### 4. Run Locally
```bash
# Backend (from backend/)
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8000

# Frontend (from frontend/)
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## Free-Forever Production Deployment

### 1. Deploy Backend on Render (Free Web Service)
1. Push your repo to GitHub (verify `backend/.env` and `frontend/.env` are NOT tracked).
2. In Render → **New Web Service** → connect your repo:
   - **Root Directory:** `backend`
   - **Runtime:** `Docker` (uses `backend/Dockerfile` with `--workers 1`)
   - **Instance Type:** `Free`
3. Add **Environment Variables** in Render Dashboard:
   - `ENVIRONMENT=production`
   - `FRONTEND_URL=https://your-frontend.vercel.app`
   - `BACKEND_URL=https://your-backend.onrender.com`
   - `ALLOWED_ORIGINS=https://your-frontend.vercel.app`
   - `ALLOWED_EMAILS=you@gmail.com`
   - `MAX_DAILY_EMAILS=50`
   - `SEND_DELAY_SECONDS=6.0`
   - `SESSION_SECRET_KEY=<generate new 32+ char prod secret>`
   - `TOKEN_ENCRYPTION_KEY=<generate new Fernet key for prod>`
   - `SESSION_COOKIE_SAMESITE=none`
   - `GOOGLE_CLIENT_ID=<your-client-id>`
   - `GOOGLE_CLIENT_SECRET=<your-client-secret>`
   - `GOOGLE_REDIRECT_URI=https://your-backend.onrender.com/api/v1/auth/google/callback`
   - `MONGODB_URI=<your-mongodb-atlas-uri>`
   - `MONGODB_DB_NAME=custom_email_agent`
4. **Keep-Alive Cron Job (10-Minute Interval):**
   - Render Free sleeps after 15 minutes of inactivity. Set up a free cron ping on **cron-job.org** or **UptimeRobot** every **10 minutes** hitting:
     - `GET https://your-backend.onrender.com/health` (or `HEAD /health`)

### 2. Deploy Frontend on Vercel (Hobby / Free)
1. In Vercel → **Add New Project** → import your repo:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
2. Add **Environment Variable**:
   - `VITE_API_BASE_URL=https://your-backend.onrender.com`
3. Deploy, then copy your Vercel URL into Render's `FRONTEND_URL` & `ALLOWED_ORIGINS` and Google Cloud Console's **Authorized JavaScript origins**.

---

## Verification Suites

```bash
# Backend
cd backend && uv run pytest -v && uv run ruff check . && uv run mypy app

# Frontend
cd frontend && npm run lint && npm run test && npm run build
```
