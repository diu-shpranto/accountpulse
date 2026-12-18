# AccountPulse — Gmail & Amazon Account Monitor

A real, functional account-monitoring dashboard with three independent modules:
**Gmail**, **Amazon**, and **Prime Video**. Built with React + Tailwind CSS
(frontend), Python FastAPI (backend), and SQLite (database).

## Honest-status rules (built into the code)

- **Passwords and OTPs are never asked for or stored** — not in imports, not in the database.
- **Gmail "Connected"** only ever comes from the account owner approving Google
  OAuth on Google's own consent screen, verified through the Gmail API
  (read-only `gmail.metadata` scope; message bodies are never read).
- **Amazon / Prime Video "Account Confirmed"** only comes from a manual
  authorized verification that you record with notes (the notes are required).
- An inconclusive check stays **Verification Required** or **Unknown**. It never
  claims an account does not exist.
- Amazon account status and Prime Video subscription status are independent.
- No CAPTCHA bypass, no bulk password submission, no account enumeration.
  Playwright is used only for permitted browser interaction / UI testing,
  never to log in to third-party accounts for you.

## Run it

**Windows:** double-click `run.bat`
**Mac/Linux:** `./run.sh`

Then open http://localhost:8000 and sign in with **admin / admin123**.
Change `ADMIN_PASSWORD` and `SECRET_KEY` in `.env` before real use.
The pre-built frontend is included (`frontend/dist`), so Node.js is not
needed to run it — only Python 3.10+.

## Connect Gmail accounts (Google OAuth)

1. In [Google Cloud Console](https://console.cloud.google.com/), create a
   project and enable the **Gmail API**.
2. Create an **OAuth 2.0 Web client** and add this redirect URI:
   `http://localhost:8000/api/oauth/callback`
3. Copy `.env.example` to `.env`, fill in `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET`, restart AccountPulse.
4. In **Gmail Accounts**, click **Connect** — the account owner approves on
   Google's screen. Tokens are encrypted at rest; **Disconnect** revokes them.

Until OAuth is configured, Gmail records stay Unknown / Verification
Required and the dashboard says so clearly.

## Import accounts

CSV or Excel with columns `email,platform,notes`
(platform = `gmail`, `amazon`, or `prime`), or paste emails manually.
You always get a preview first: new / duplicate / invalid counts.
See `sample-import.csv`. Clearly-labeled sample data can be loaded and
removed from **Settings**.

## Reports

Separate Gmail / Amazon / Prime Video reports plus a combined report,
each with search, status filter, date range, status grouping, and
**Excel (.xlsx)** / **CSV** export. Activity logs and verification
history record imports, checks, connection changes, and exports.

## Project structure

```
accountpulse/
  backend/app/     FastAPI app (main, config, database, security,
                   google_oauth, reports)
  frontend/        React + Tailwind source (src/) and pre-built dist/
  tests/           API tests (python -m pytest tests -q)
  run.bat / run.sh One-click start
  .env.example     Configuration template
  sample-import.csv
```

## Development

```bash
# backend
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
uvicorn backend.app.main:app --reload --port 8000

# frontend (separate terminal)
cd frontend && npm install && npm run dev   # http://localhost:5173
npm run build                               # refresh frontend/dist
```

## Deployment notes

- Set a strong `SECRET_KEY`, `ADMIN_PASSWORD`, and `COOKIE_SECURE=true`
  behind HTTPS; update `GOOGLE_REDIRECT_URI` to your public URL and add it
  in Google Cloud Console.
- SQLite is fine for a single-operator tool. For multi-user hosting, move
  to PostgreSQL and put the app behind a reverse proxy.
