# Custom Email Agent — Gmail OAuth 2.0 Studio

A personal, production-ready **Mass Custom Email Agent** built with **React + TypeScript + Tailwind CSS + ShadCN UI** on the frontend and **FastAPI (Python 3.12) + MongoDB** on the backend, adhering strictly to **SOLID**, **DRY**, and **Ports & Adapters** architecture.

---

## Key Capabilities

1. **Mixed Recipient Scenarios in One Studio**
   - **Shared Template + `{{name}}`:** Send identical Subject/Body copy to 20+ recipients while personalizing `{{name}}` (and custom variables like `{{company}}` or `{{role}}`) in both the Subject and Body.
   - **Custom Bulk Paste:** Import CSV, TSV (Excel/Google Sheets), JSON, or pipe-delimited rows (`email | name | subject | body | group`) with inline table editing and per-recipient overrides.
   - **Mixed Batches & Domain Interleaving:** Combine templated and custom emails in one batch, group recipients by company/tag, and automatically interleave recipient domains with randomized jitter delays (`3s–6s` default) to protect deliverability.
2. **Zero-Storage PDF & File Attachments**
   - Uploaded PDFs stay strictly in **browser memory** during authoring/preview and are streamed over `multipart/form-data` into **backend RAM only** for active dispatch.
   - Attachments are validated by magic bytes (`%PDF-`), embedded directly into MIME payloads for the Gmail API, and **purged immediately in a `finally:` block** after dispatch—never written to disk, `/tmp`, or MongoDB. MongoDB logs metadata only (`filename`, `mime_type`, `size_bytes`).
3. **Live Pre-Flight Preview, SSE Progress & History**
   - Step through every rendered email (`DOMPurify`-sanitized HTML + plain text fallback) before sending.
   - Monitor live per-recipient status via Server-Sent Events (SSE), cancel mid-batch, retry failed recipients, and inspect delivery audit logs + Gmail Message IDs in History.

---

## Architecture Overview

- **`backend/app/domain/`**: Pure domain models, typed exceptions, and `Protocol` ports (`EmailProvider`, `TokenCipher`, `UserRepository`, `AccountRepository`, `TemplateRepository`, `CampaignRepository`, `EmailJobRepository`, `QuotaRepository`, `ProgressPublisher`).
- **`backend/app/services/`**: Single-responsibility services (`AuthService`, `TemplateEngine`, `BulkInputParser`, `AttachmentGuard`, `MimeBuilder`, `JitterPacer`, `DispatchService`).
- **`backend/app/adapters/`**: Swappable infrastructure adapters (`GmailApiProvider`, `MongoRepositories`, `FernetTokenCipher`, `SessionManager`, `SSEProgressBus`).
- **`frontend/src/`**: Modular React + TypeScript + ShadCN UI (`AppShell`, `ConnectGoogleScreen`, `ComposerPanel` with TipTap + `cmdk`, `RecipientsPanel` with `@tanstack/react-table`, `AttachmentDropzone`, `PreviewDrawer`, `DispatchMonitorDialog`, `CampaignHistoryView`).

---

## Security Highlights

- **Least-Privilege Google OAuth 2.0 + PKCE (`S256`):** Requests only `gmail.send`, `openid`, `email`, and `profile`.
- **Fail-Closed Allowlist (`ALLOWED_EMAILS`):** Rejects any Google account not explicitly listed in `.env` with `403 Forbidden`.
- **Encrypted Tokens & HttpOnly Cookies:** OAuth tokens are encrypted at rest in MongoDB using **Fernet** (`TOKEN_ENCRYPTION_KEY`); browser sessions use signed `HttpOnly` cookies (never `localStorage`).
- **Production Fail-Fast Guard:** Setting `ENVIRONMENT=production` refuses to boot with insecure dev defaults or empty `ALLOWED_EMAILS`.
- **Injection & Quota Safeguards:** Blocks `\r\n` MIME header injection, sanitizes HTML via `nh3` + `DOMPurify`, enforces magic-byte PDF validation, rate-limits endpoints, and caps daily sends (`MAX_DAILY_EMAILS=50`).

---

## Local Development Setup

### 1. Prerequisites
- Python 3.12 + `uv`
- Node.js 20+ (`npm`)
- MongoDB (local via `docker compose up -d` or a **MongoDB Atlas** connection string)
- Google Cloud Console OAuth 2.0 Web Client credentials

### 2. Google Cloud Console Setup
1. Create a project in [Google Cloud Console](https://console.cloud.google.com/).
2. Enable the **Gmail API**.
3. Configure **OAuth consent screen** (External with your email added as a **Test User**, or **Internal** if using Google Workspace) and add scope `https://www.googleapis.com/auth/gmail.send`.
4. Create **OAuth 2.0 Client ID (Web application)**:
   - **Authorized JavaScript origins:** `http://localhost:5173` (plus your deployed Vercel URL later)
   - **Authorized redirect URIs:** `http://localhost:8000/api/v1/auth/google/callback` (plus your deployed callback URL)

### 3. Configure `.env` Files
Generate strong secrets:
```bash
python -c "import secrets; print('SESSION_SECRET_KEY=' + secrets.token_urlsafe(32))"
python -c "from cryptography.fernet import Fernet; print('TOKEN_ENCRYPTION_KEY=' + Fernet.generate_key().decode())"
```
Copy `backend/.env.example` to `backend/.env` and fill in `ALLOWED_EMAILS`, `SESSION_SECRET_KEY`, `TOKEN_ENCRYPTION_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `MONGODB_URI`.

### 4. Start Services
```bash
# 1. Start local MongoDB (skip if using MongoDB Atlas)
docker compose up -d

# 2. Start Backend (from backend/)
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8000

# 3. Start Frontend (from frontend/)
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## Production Deployment Guide

### 1. Database — MongoDB Atlas
Create a free M0 cluster, create a database user, restrict network access (or configure your backend host egress), and copy the `mongodb+srv://...` URI.

### 2. Backend — Render / Railway / Fly.io (Docker)
Deploy `backend/` using [backend/Dockerfile](backend/Dockerfile).
- Keep `--workers 1` (already configured in `Dockerfile`) so active batches share the in-memory RAM attachment registry.
- Set environment variables:
  - `ENVIRONMENT=production`
  - `FRONTEND_URL=https://your-app.vercel.app`
  - `BACKEND_URL=https://your-api.onrender.com`
  - `ALLOWED_ORIGINS=https://your-app.vercel.app`
  - `ALLOWED_EMAILS=you@gmail.com`
  - `SESSION_SECRET_KEY=<generated>`
  - `TOKEN_ENCRYPTION_KEY=<generated>`
  - `GOOGLE_CLIENT_ID=...`
  - `GOOGLE_CLIENT_SECRET=...`
  - `GOOGLE_REDIRECT_URI=https://your-api.onrender.com/api/v1/auth/google/callback`
  - `SESSION_COOKIE_SAMESITE=none` *(required if frontend and backend are on different domains; use `lax` if proxying `/api/*` through Vercel or sharing a parent domain like `app.yourdomain.com` + `api.yourdomain.com`)*
  - `MONGODB_URI=<atlas-uri>`

### 3. Frontend — Vercel
Deploy `frontend/` (Root Directory: `frontend`):
- Build command: `npm run build`, Output directory: `dist`
- Set `VITE_API_BASE_URL=https://your-api.onrender.com`
- Add `https://your-api.onrender.com/api/v1/auth/google/callback` to Google Cloud Console's **Authorized redirect URIs**.

---

## Running Verification Suites

```bash
# Backend unit & integration tests, lint, and strict type checking
cd backend
uv run pytest -v
uv run ruff check .
uv run mypy app

# Frontend lint, Vitest component/unit tests, and TypeScript + Vite build
cd frontend
npm run lint
npm run test
npm run build
```
