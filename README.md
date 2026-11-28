# Custom Email Agent — Gmail OAuth 2.0 Studio

[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![Python](https://img.shields.io/badge/Python-3.12+-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5+-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-v4-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas_%2F_Docker-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](#license)

A personal, production-ready **Mass Email Studio** that delivers personalized emails directly through your own Gmail account using **Gmail OAuth 2.0**. Built with **FastAPI (Python 3.12)** following **SOLID & Ports-and-Adapters** architecture on the backend, and **React 19 + TypeScript + Vite + Tailwind CSS + ShadCN UI** on the frontend.

---

## Key Features

- **Mixed Recipient Studio:** Mix templated emails (`{{name}}`, `{{company}}`) and bespoke custom content in a single batch. Import via CSV, TSV (Sheets/Excel), JSON, or pipe-delimited text with an inline editable grid.
- **Zero-Storage PDF Pipeline:** File attachments stay in browser memory and stream into backend RAM only. Magic bytes (`%PDF-`) validated, built into in-memory MIME payloads, and purged immediately in a `finally` block after dispatch. No files touch disk or database.
- **Anti-Spam Pacing & Quotas:** Automatic 6-second sequential delay (`SEND_DELAY_SECONDS=6.0`) between dispatches to protect domain reputation, with daily quota safeguards (`MAX_DAILY_EMAILS=50`).
- **Live SSE Tracking & Recovery:** Stream real-time dispatch progress over Server-Sent Events (SSE). Pause, cancel, or 1-click retry failed recipients.
- **Pre-Flight Preview Drawer:** Inspect HTML (`DOMPurify` / `nh3` sanitized) and plain-text output before sending.
- **Security-First:** Fernet AES-128 encrypted refresh tokens, signed HTTP-only cookies, and an authorized user whitelist (`ALLOWED_EMAILS`).

---

## Tech Stack & Architecture

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Radix UI / ShadCN, TanStack Table, TipTap.
- **Backend:** FastAPI (Python 3.12), Pydantic v2, Motor (Async MongoDB), itsdangerous, Cryptography (Fernet), SlowAPI.
- **Architecture:** Hexagonal / Ports & Adapters (`domain` ➔ `services` ➔ `adapters` ➔ `api`).

---

## Quickstart: Local Setup (5 Steps)

### 1. Prerequisites
- **Python 3.12+** & **[uv](https://astral.sh/uv)** (or pip)
- **Node.js 20+** & **npm**
- **Docker** (for local MongoDB) or a free [MongoDB Atlas](https://www.mongodb.com/atlas) account
- **Google Cloud Console** account

### 2. Clone Repository
```bash
git clone https://github.com/iamalok123/custom-gmail-automation-agent.git
cd custom-gmail-automation-agent
```

### 3. Start Database
```bash
# Option A: Local MongoDB via Docker (recommended)
docker compose up -d

# Option B: MongoDB Atlas Free M0
# Create a cluster, allow your IP under Network Access, and get your connection string.
```

### 4. Configure Google Cloud OAuth 2.0
1. Open [Google Cloud Console](https://console.cloud.google.com/) and enable the **Gmail API**.
2. Under **OAuth consent screen** (External):
   - Add scope: `https://www.googleapis.com/auth/gmail.send`
   - Add your Gmail address under **Test users**.
3. Under **Credentials > Create Credentials > OAuth client ID** (Web application):
   - **Authorized JavaScript origins:** `http://localhost:5173`
   - **Authorized redirect URIs:** `http://localhost:8000/api/v1/auth/google/callback`

### 5. Configure Environments & Run

#### Backend Setup
```bash
# Copy template and generate encryption keys
cp backend/.env.example backend/.env

# Generate secret keys with Python:
# python -c "import secrets; print(secrets.token_urlsafe(32))"
# python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Fill in `backend/.env`:
```env
ENVIRONMENT=development
FRONTEND_URL=http://localhost:5173
BACKEND_URL=http://localhost:8000
ALLOWED_ORIGINS=http://localhost:5173
ALLOWED_EMAILS=your.email@gmail.com
SESSION_SECRET_KEY=<32-char-random-secret>
TOKEN_ENCRYPTION_KEY=<generated-fernet-key>
GOOGLE_CLIENT_ID=<your-google-client-id>
GOOGLE_CLIENT_SECRET=<your-google-client-secret>
GOOGLE_REDIRECT_URI=http://localhost:8000/api/v1/auth/google/callback
MONGODB_URI=mongodb://localhost:27017
MONGODB_DB_NAME=custom_email_agent
```

Launch Backend:
```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8000
```
*API running at `http://localhost:8000` (Docs: `http://localhost:8000/docs`).*

#### Frontend Setup
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
*App running at `http://localhost:5173`. Open in browser and click **Connect with Google**.*

---

## Project Structure

```text
custom_email_agent/
├── docker-compose.yml          # Local MongoDB service
├── backend/
│   ├── app/
│   │   ├── api/v1/             # Endpoints: /auth, /campaigns, /templates, /health
│   │   ├── domain/             # Models, ports, domain exceptions
│   │   ├── services/           # Business logic: bulk parser, dispatch, pacer, mime
│   │   ├── adapters/           # MongoDB repositories, Gmail client, Fernet crypto
│   │   ├── config.py           # Pydantic Settings
│   │   └── main.py             # ASGI app entrypoint
│   ├── tests/                  # Pytest unit & integration tests
│   └── pyproject.toml          # uv / Python dependencies
└── frontend/
    ├── src/
    │   ├── features/           # composer, recipients, attachments, preview, dispatch, history
    │   ├── components/         # ShadCN / Radix UI components
    │   └── lib/                # API client & studio helpers
    └── package.json            # Node.js dependencies
```

---

## Environment Variables Reference

| Variable | Location | Description | Default (Local) |
|---|---|---|---|
| `ALLOWED_EMAILS` | `backend/.env` | Whitelist of authorized sender Gmail addresses | *Required* |
| `GOOGLE_CLIENT_ID` | `backend/.env` | Google OAuth 2.0 Web Client ID | *Required* |
| `GOOGLE_CLIENT_SECRET` | `backend/.env` | Google OAuth 2.0 Web Client Secret | *Required* |
| `SESSION_SECRET_KEY` | `backend/.env` | 32+ char secret for signing session cookies | *Required* |
| `TOKEN_ENCRYPTION_KEY` | `backend/.env` | Fernet base64 key for encrypting OAuth tokens | *Required* |
| `MONGODB_URI` | `backend/.env` | MongoDB connection string | `mongodb://localhost:27017` |
| `SEND_DELAY_SECONDS` | `backend/.env` | Anti-spam delay between individual emails | `6.0` |
| `MAX_DAILY_EMAILS` | `backend/.env` | Maximum emails allowed per calendar day | `50` |
| `VITE_API_BASE_URL` | `frontend/.env`| Backend API base URL | `http://localhost:8000` |

---

## Verification & Tests

```bash
# Backend Quality Checks (tests, lint, type-check)
cd backend
uv run pytest -v
uv run ruff check .
uv run mypy app

# Frontend Quality Checks (lint, tests, build)
cd frontend
npm run lint
npm test
npm run build
```

---

## Production Deployment (Free Tier)

- **Backend (Render):** Deploy as Web Service (`backend/Dockerfile`, Root: `backend`). Set environment variables (`ENVIRONMENT=production`, `SESSION_COOKIE_SAMESITE=none`). Free instances sleep after 15m; configure a 10-minute ping via [cron-job.org](https://cron-job.org/) to `GET /health`.
- **Frontend (Vercel):** Deploy Vite app (Root: `frontend`, Build: `npm run build`, Output: `dist`). Set `VITE_API_BASE_URL=https://your-backend.onrender.com`.
- **OAuth Origins:** Add your Vercel URL to Google Cloud Console JavaScript Origins and Render `ALLOWED_ORIGINS`.

---

## Troubleshooting

- **"Access blocked: This app has not been verified"** ➔ Add your Gmail to **Test users** under Google Cloud Console *OAuth consent screen*.
- **"403 Forbidden: Email is not authorized"** ➔ Ensure the logged-in email is listed in `ALLOWED_EMAILS` in `backend/.env`.
- **"redirect_uri_mismatch"** ➔ Verify redirect URI matches `http://localhost:8000/api/v1/auth/google/callback` exactly.

---

## License

This project is open-source under the [MIT License](https://opensource.org/licenses/MIT).
