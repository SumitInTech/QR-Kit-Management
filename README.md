# GPay QR Kit Management System

Full-stack application for managing bulk QR data uploads, validation, production runs, operator scanning, kit assembly, master box packing, and end-to-end traceability.

## Architecture

- **Frontend:** Next.js 14 (React 18, JSX) in `frontend/` — runs on `http://localhost:3000` and proxies `/api/*` requests to the backend.
- **Backend:** FastAPI + SQLAlchemy (SQLite by default) in `backend/` — runs on `http://localhost:8000`.

## Prerequisites

- **Python** 3.11+
- **Node.js** 18+ and **npm**

## Setup & Running Locally

### 1. Backend (FastAPI)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env   # optional: customize DATABASE_URL or CORS_ORIGINS
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

On startup, the backend automatically initializes the database schema and seeds initial configuration data if empty.

### 2. Frontend (Next.js)

```bash
cd frontend
npm install
cp .env.example .env.local   # optional: customize BACKEND_URL
npm run dev
```

Open `http://localhost:3000` in your browser.

## Environment Variables

- **Backend (`backend/.env`):**
  - `DATABASE_URL` — SQLAlchemy database URL (defaults to local SQLite `backend/app/qr_kit.db`)
  - `CORS_ORIGINS` — Comma-separated allowed origins (defaults to `http://localhost:3000,http://127.0.0.1:3000`)
- **Frontend (`frontend/.env.local`):**
  - `BACKEND_URL` — Backend URL for Next.js `/api/*` rewrites (defaults to `http://localhost:8000`)

## Useful Commands

- **Frontend lint:** `cd frontend && npm run lint`
- **Backend API docs:** `http://localhost:8000/docs`
