# Hogwarts Watchhouse

Full-stack **Hogwarts Watchhouse** application preserving the original Persian (RTL) multi-page frontend alongside a Node.js + Express + SQLite + WebSocket backend in `/backend`.

## Architecture Overview

- **Frontend (repository root):** Vanilla HTML, CSS, and ES modules (`index.html`, `watchhouse.html`, `test.html`, `account.html`, `my-house.html`, `my-house-profile.html`, `history-house.html`, `hogwarts-challenge.html`, `admin.html`).
  - Shared HTTP/WebSocket client: `assets/api.js`
  - Shared navbar behavior: `assets/nav.js`
  - Shared Fat Lady overlay helper: `assets/fat-lady.js`
- **Backend (`/backend`):**
  - Express REST API under `/api/v1/*`
  - Real-time Owl Chat via WebSocket at `/ws`
  - SQLite persistence via Node's built-in `node:sqlite` (`backend/data/watchhouse.db`, zero native build step)
  - Server-side `HttpOnly` cookie sessions + `crypto.scrypt` password hashing + Zod validation + rate limiting
  - Role-based access control (`full` vs `house` moderator) and ban enforcement (`chat` / `scrolls` / `both`)

## Prerequisites

- **Node.js `>= 22.13.0`** (tested on `v26.14.0`). No external database server required.
- On Windows PowerShell where script execution policy restricts `npm.ps1`, use `npm.cmd`.

## Quick Start (Recommended Single-Origin Dev Mode)

By default, `SERVE_FRONTEND=true` in `backend/.env` lets the backend serve both the API and the static frontend from `http://127.0.0.1:4000` so `HttpOnly` cookies work seamlessly with zero CORS setup.

```powershell
cd backend
Copy-Item .env.example .env   # (Skip if backend/.env already exists; customize secrets/passwords)
npm.cmd install
npm.cmd run db:seed
npm.cmd run dev
```

Open:
- **Main site:** `http://127.0.0.1:4000/`
- **Account (login/register):** `http://127.0.0.1:4000/account.html`
- **Sorting Ceremony:** `http://127.0.0.1:4000/test.html`
- **Challenge Hub:** `http://127.0.0.1:4000/hogwarts-challenge.html`
- **Admin Panel:** `http://127.0.0.1:4000/admin.html`
- **Health check:** `http://127.0.0.1:4000/api/v1/health`

## Running Frontend & Backend Separately

1. Start the backend API on port `4000`:
   ```powershell
   cd backend
   npm.cmd run dev
   ```
2. Serve the repository root on port `5500` (e.g., VS Code Live Server or `npx.cmd serve . -l 5500`).
3. Ensure your frontend origin is listed in `FRONTEND_ORIGIN` inside `backend/.env` (default includes `http://localhost:5500` and `http://127.0.0.1:5500`).
   - `assets/api.js` automatically targets `http://localhost:4000` / `http://127.0.0.1:4000` during local dev. For production deployments on a different domain, set `<meta name="hogwarts-api-base" content="https://api.example.com" />` or `window.HOGWARTS_API_BASE`.

## Environment Variables (`backend/.env`)

| Variable | Description |
| --- | --- |
| `PORT` / `HOST` | Server listen port and bind address (default `4000` / `127.0.0.1`). |
| `FRONTEND_ORIGIN` | Comma-separated allowed CORS origins with credentials. |
| `DB_PATH` | SQLite database file path (default `./data/watchhouse.db`). |
| `SERVE_FRONTEND` | Serve static frontend files from the repo root (`true`/`false`). |
| `COOKIE_SECURE` | Set `true` in HTTPS production environments. |
| `SORTING_SECRET` | Secret used to generate/verify paid sorting unlock codes (kept server-side only). |
| `STAFF_PASSWORD_*` | Initial passwords for the 5 seeded staff accounts (`DUMBLEDORE`, `SNAPE`, `MCGONAGALL`, `FLITWICK`, `SPROUT`). |
| `BOT_API_KEY` | Optional shared header key (`X-Bot-Api-Key`) for `POST /api/v1/sorting/issue-code`. |

### Generating a Sorting Unlock Code (CLI)

```powershell
cd backend
npm.cmd run sorting:code -- 7X8Q8ZQU-3
```

### Resetting Staff Seed Passwords

```powershell
cd backend
node db/seed.js --reset-staff
```

## Running Tests

```powershell
cd backend
npm.cmd test
```

The test suite uses Node's built-in test runner against an in-memory SQLite database and covers sorting quotas/unlock codes, auth/profile/notebook validation, quests, riddle grading, scrolls interactions, chat messages/reports, RBAC enforcement, and timed bans.

## Notes on Optional Future Assets / Integrations

- **Watchhouse video player:** `#watchhouse-player` in `watchhouse.html` preserves all curtain/playback UI and is ready for a `<source>` URL.
- **Google OAuth:** `GET /api/v1/auth/google` returns a clear `501` placeholder until `GOOGLE_CLIENT_ID` and the OAuth callback are configured.
- **Media optimization:** The large animated `.webp` files in `assets/*/history/` (`gryffindor-vid1.webp` 3.1 MB, `slytherin-vid1.webp` 3.6 MB, `ravenclaw-vid1.webp` 6.6 MB, `hufflepuff-vid1.webp` 7.6 MB) were left untouched to preserve visual fidelity; converting them to WebM/MP4 later would significantly improve load time.
