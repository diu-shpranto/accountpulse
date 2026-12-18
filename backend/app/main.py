"""AccountPulse — Gmail & Amazon Account Monitor (FastAPI + SQLite).

Integrity rules enforced here:
- Passwords / OTPs are never accepted or stored.
- Gmail "Connected" only comes from a real Google OAuth + Gmail API result.
- Amazon / Prime "Account Confirmed" only from a manual authorized
  verification recorded with notes; inconclusive checks stay
  "Verification Required" / "Unknown", never "does not exist".
"""
from __future__ import annotations
import csv, io, re
from typing import Optional

from fastapi import Cookie, Depends, FastAPI, File, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import google_oauth
from .config import PLATFORMS, PLATFORM_LABELS, STATUSES, SUBSCRIPTION_STATUSES, settings
from .database import (connect, get_account, init_db, log, public_account,
                       record_verification, update_account, utcnow_iso)
from .reports import to_csv, to_xlsx
from .security import (check_admin_credentials, create_oauth_state,
                       create_session_token, decrypt_token, read_oauth_state,
                       read_session_token)

from contextlib import asynccontextmanager

@asynccontextmanager
async def lifespan(_app):
    init_db()
    yield

app = FastAPI(title="AccountPulse", version="1.0.0", lifespan=lifespan)
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
COOKIE = "accountpulse_session"

def require_auth(accountpulse_session: Optional[str] = Cookie(default=None)) -> str:
    user = read_session_token(accountpulse_session or "")
    if not user:
        raise HTTPException(401, "Not signed in")
    return user

# ---------------------------------------------------------------- auth
class LoginBody(BaseModel):
    username: str
    password: str

@app.post("/api/auth/login")
def login(body: LoginBody, response: Response):
    if not check_admin_credentials(body.username, body.password):
        raise HTTPException(401, "Wrong username or password")
    response.set_cookie(COOKIE, create_session_token(body.username),
                        max_age=settings.session_max_age, httponly=True,
                        samesite="lax", secure=settings.cookie_secure)
    log("login", f"{body.username} signed in")
    return {"ok": True, "username": body.username}

@app.post("/api/auth/logout")
def logout(response: Response, _u: str = Depends(require_auth)):
    response.delete_cookie(COOKIE)
    return {"ok": True}

@app.get("/api/auth/me")
def me(user: str = Depends(require_auth)):
    return {"username": user, "oauth_configured": settings.oauth_configured}

@app.get("/api/health")
def health():
    return {"ok": True, "app": "AccountPulse"}

# ---------------------------------------------------------------- overview
@app.get("/api/overview")
def overview(_u: str = Depends(require_auth)):
    with connect() as c:
        rows = [dict(r) for r in c.execute("SELECT platform,status,COUNT(*) n FROM accounts GROUP BY platform,status")]
        total = c.execute("SELECT COUNT(*) n FROM accounts").fetchone()["n"]
        sample = c.execute("SELECT COUNT(*) n FROM accounts WHERE is_sample=1").fetchone()["n"]
        activity = [dict(r) for r in c.execute(
            "SELECT * FROM activity_logs ORDER BY id DESC LIMIT 8")]
        history = [dict(r) for r in c.execute(
            "SELECT * FROM verification_history ORDER BY id DESC LIMIT 8")]
    def count(platform=None, status=None):
        return sum(r["n"] for r in rows
                   if (platform is None or r["platform"] == platform)
                   and (status is None or r["status"] == status))
    return {
        "cards": {
            "total": total,
            "gmail_connected": count("gmail", "Connected"),
            "amazon_confirmed": count("amazon", "Account Confirmed"),
            "prime_confirmed": count("prime", "Account Confirmed"),
            "verification_required": count(status="Verification Required"),
            "unknown": count(status="Unknown"),
        },
        "by_platform": {p: count(p) for p in PLATFORMS},
        "by_status": {s: count(status=s) for s in
                      ["Connected", "Account Confirmed", "Not Confirmed", "Disconnected",
                       "Authorization Expired", "Verification Required", "Unknown"]},
        "sample_count": sample,
        "oauth_configured": settings.oauth_configured,
        "recent_activity": activity,
        "verification_history": history,
    }

# ---------------------------------------------------------------- accounts
@app.get("/api/accounts")
def list_accounts(platform: str = "", status: str = "", search: str = "",
                  _u: str = Depends(require_auth)):
    q = "SELECT * FROM accounts WHERE 1=1"; args = []
    if platform in PLATFORMS:
        q += " AND platform=?"; args.append(platform)
    if status:
        q += " AND status=?"; args.append(status)
    if search:
        q += " AND email LIKE ?"; args.append(f"%{search.lower()}%")
    q += " ORDER BY platform, email"
    with connect() as c:
        return {"accounts": [public_account(r) for r in c.execute(q, args)],
                "statuses": STATUSES}

class AccountRow(BaseModel):
    email: str
    platform: str = "gmail"
    notes: str = ""

class ImportBody(BaseModel):
    rows: list[AccountRow]
    source: str = "manual"

def _clean_rows(rows: list[AccountRow]):
    """Returns (valid, duplicates, invalid) — duplicates vs DB and within batch."""
    with connect() as c:
        existing = {(r["email"], r["platform"]) for r in
                    c.execute("SELECT email,platform FROM accounts")}
    valid, dup, invalid, seen = [], 0, 0, set()
    for r in rows:
        email = r.email.strip().lower()
        platform = r.platform.strip().lower().replace("prime video", "prime").replace("primevideo", "prime")
        if platform not in PLATFORMS or not EMAIL_RE.match(email):
            invalid += 1; continue
        if (email, platform) in existing or (email, platform) in seen:
            dup += 1; continue
        seen.add((email, platform))
        valid.append({"email": email, "platform": platform, "notes": r.notes.strip()[:500]})
    return valid, dup, invalid

@app.post("/api/accounts/import/preview")
def import_preview(body: ImportBody, _u: str = Depends(require_auth)):
    valid, dup, invalid = _clean_rows(body.rows)
    return {"valid": valid, "duplicates": dup, "invalid": invalid, "total": len(body.rows)}

@app.post("/api/accounts/import")
def import_accounts(body: ImportBody, _u: str = Depends(require_auth)):
    valid, dup, invalid = _clean_rows(body.rows)
    now = utcnow_iso()
    with connect() as c:
        c.executemany(
            "INSERT INTO accounts(email,platform,status,notes,created_at,updated_at) VALUES(?,?,'Unknown',?,?,?)",
            [(v["email"], v["platform"], v["notes"], now, now) for v in valid])
        c.execute("INSERT INTO import_history(source,total,added,duplicates,invalid,created_at) VALUES(?,?,?,?,?,?)",
                  (body.source, len(body.rows), len(valid), dup, invalid, now))
    log("import", f"Imported {len(valid)} account(s) from {body.source} "
                  f"({dup} duplicate, {invalid} invalid skipped)")
    return {"added": len(valid), "duplicates": dup, "invalid": invalid}

@app.post("/api/accounts/import/file")
async def import_file(file: UploadFile = File(...), _u: str = Depends(require_auth)):
    """Parse CSV/XLSX and return a preview (nothing is saved yet)."""
    name = (file.filename or "").lower()
    raw = await file.read()
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(400, "File too large (max 5 MB)")
    rows: list[AccountRow] = []
    try:
        if name.endswith(".csv"):
            text = raw.decode("utf-8-sig", errors="strict")
            for rec in csv.DictReader(io.StringIO(text)):
                rec = {(k or "").strip().lower(): (v or "").strip() for k, v in rec.items()}
                if rec.get("email"):
                    rows.append(AccountRow(email=rec["email"],
                                           platform=rec.get("platform") or "gmail",
                                           notes=rec.get("notes", "")))
        elif name.endswith((".xlsx", ".xlsm")):
            from openpyxl import load_workbook
            ws = load_workbook(io.BytesIO(raw), read_only=True).active
            it = ws.iter_rows(values_only=True)
            header = [str(h or "").strip().lower() for h in next(it, [])]
            idx = {h: i for i, h in enumerate(header)}
            if "email" not in idx:
                raise HTTPException(400, "Excel file needs an 'email' column")
            for line in it:
                email = str(line[idx["email"]] or "").strip()
                if email:
                    rows.append(AccountRow(
                        email=email,
                        platform=str(line[idx["platform"]] or "gmail") if "platform" in idx else "gmail",
                        notes=str(line[idx["notes"]] or "") if "notes" in idx else ""))
        else:
            raise HTTPException(400, "Only .csv and .xlsx files are supported")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(400, f"Could not read file: {exc}")
    valid, dup, invalid = _clean_rows(rows)
    return {"valid": valid, "duplicates": dup, "invalid": invalid,
            "total": len(rows), "source": file.filename}

@app.get("/api/imports")
def import_history(_u: str = Depends(require_auth)):
    with connect() as c:
        return {"imports": [dict(r) for r in c.execute(
            "SELECT * FROM import_history ORDER BY id DESC LIMIT 50")]}

@app.delete("/api/accounts/{account_id}")
def delete_account(account_id: int, _u: str = Depends(require_auth)):
    row = get_account(account_id)
    if not row:
        raise HTTPException(404, "Account not found")
    with connect() as c:
        c.execute("DELETE FROM accounts WHERE id=?", (account_id,))
    log("delete", f"Removed {row['email']} ({PLATFORM_LABELS[row['platform']]})", row["platform"])
    return {"ok": True}

# ------------------------------------------------------- verification
class ManualVerifyBody(BaseModel):
    status: str
    notes: str = ""
    subscription_status: str = ""

@app.post("/api/accounts/{account_id}/manual-verify")
def manual_verify(account_id: int, body: ManualVerifyBody, _u: str = Depends(require_auth)):
    row = get_account(account_id)
    if not row:
        raise HTTPException(404, "Account not found")
    if row["platform"] == "gmail":
        raise HTTPException(400, "Gmail status comes from Google OAuth, not manual entry")
    if body.status not in STATUSES[row["platform"]]:
        raise HTTPException(400, f"Invalid status for {row['platform']}")
    if body.status == "Account Confirmed" and not body.notes.strip():
        raise HTTPException(400, "Add verification notes: how was this account "
                                 "confirmed through an authorized check?")
    fields = {"status": body.status, "verification_notes": body.notes.strip()[:1000],
              "error_details": "", "last_checked": utcnow_iso()}
    if row["platform"] == "prime" and body.subscription_status in SUBSCRIPTION_STATUSES:
        fields["subscription_status"] = body.subscription_status
    update_account(account_id, **fields)
    record_verification(account_id, row["email"], row["platform"], body.status, body.notes.strip())
    log("verification", f"{row['email']} marked {body.status} (manual authorized check)",
        row["platform"])
    return {"ok": True, "account": public_account(get_account(account_id))}

@app.post("/api/accounts/{account_id}/verify")
def verify_gmail(account_id: int, _u: str = Depends(require_auth)):
    row = get_account(account_id)
    if not row:
        raise HTTPException(404, "Account not found")
    if row["platform"] != "gmail":
        raise HTTPException(400, "Use the manual authorized verification workflow "
                                 "for Amazon / Prime Video")
    result = google_oauth.verify_account(row)
    record_verification(account_id, row["email"], "gmail", result["status"],
                        result.get("error_details", ""))
    log("verification", f"Gmail check for {row['email']}: {result['status']}", "gmail")
    return {"ok": True, **result, "account": public_account(get_account(account_id))}

@app.post("/api/accounts/{account_id}/disconnect")
def disconnect(account_id: int, _u: str = Depends(require_auth)):
    row = get_account(account_id)
    if not row:
        raise HTTPException(404, "Account not found")
    token = decrypt_token(row["refresh_token_enc"]) or decrypt_token(row["access_token_enc"])
    if token:
        google_oauth.revoke_token(token)
    update_account(account_id, access_token_enc="", refresh_token_enc="",
                   token_expiry=None, scopes="",
                   status="Disconnected" if row["platform"] == "gmail" else row["status"])
    log("connection", f"Disconnected {row['email']}", row["platform"])
    return {"ok": True}

# ---------------------------------------------------------------- OAuth
@app.get("/api/oauth/start")
def oauth_start(email: str = "", _u: str = Depends(require_auth)):
    if not settings.oauth_configured:
        raise HTTPException(400, "Google OAuth is not configured. Add GOOGLE_CLIENT_ID "
                                 "and GOOGLE_CLIENT_SECRET to .env (see README).")
    return {"auth_url": google_oauth.build_auth_url(create_oauth_state(email), email)}

@app.get("/api/oauth/callback")
def oauth_callback(code: str = "", state: str = "", error: str = ""):
    if error or not code or read_oauth_state(state) is None:
        return RedirectResponse("/?oauth=failed")
    try:
        token_data = google_oauth.exchange_code(code)
        info = google_oauth.fetch_userinfo(token_data["access_token"])
    except Exception:
        return RedirectResponse("/?oauth=failed")
    email = (info.get("email") or "").lower()
    if not email:
        return RedirectResponse("/?oauth=failed")
    now = utcnow_iso()
    with connect() as c:
        c.execute("INSERT OR IGNORE INTO accounts(email,platform,status,created_at,updated_at) "
                  "VALUES(?,'gmail','Unknown',?,?)", (email, now, now))
        row = c.execute("SELECT * FROM accounts WHERE email=? AND platform='gmail'",
                        (email,)).fetchone()
    google_oauth.store_tokens(row["id"], token_data)
    result = google_oauth.verify_account(get_account(row["id"]))
    record_verification(row["id"], email, "gmail", result["status"], "Google OAuth connect")
    log("connection", f"Gmail connected via OAuth: {email} ({result['status']})", "gmail")
    return RedirectResponse("/?oauth=connected")

# ---------------------------------------------------------------- reports
def _report_rows(report: str, search: str, status: str, date_from: str, date_to: str):
    q = "SELECT * FROM accounts WHERE 1=1"; args = []
    if report in PLATFORMS:
        q += " AND platform=?"; args.append(report)
    if status:
        q += " AND status=?"; args.append(status)
    if search:
        q += " AND email LIKE ?"; args.append(f"%{search.lower()}%")
    if date_from:
        q += " AND date(COALESCE(last_checked,created_at))>=date(?)"; args.append(date_from)
    if date_to:
        q += " AND date(COALESCE(last_checked,created_at))<=date(?)"; args.append(date_to)
    q += " ORDER BY platform,email"
    with connect() as c:
        return [public_account(r) for r in c.execute(q, args)]

@app.get("/api/reports/preview")
def report_preview(report: str = "combined", search: str = "", status: str = "",
                   date_from: str = "", date_to: str = "", _u: str = Depends(require_auth)):
    if report not in PLATFORMS + ["combined"]:
        raise HTTPException(400, "Unknown report")
    rows = _report_rows(report, search, status, date_from, date_to)
    groups: dict[str, int] = {}
    for r in rows:
        groups[r["status"]] = groups.get(r["status"], 0) + 1
    return {"rows": rows, "groups": groups}

@app.get("/api/reports/export")
def report_export(report: str = "combined", format: str = "csv", search: str = "",
                  status: str = "", date_from: str = "", date_to: str = "",
                  _u: str = Depends(require_auth)):
    if report not in PLATFORMS + ["combined"] or format not in ("csv", "xlsx"):
        raise HTTPException(400, "Unknown report or format")
    rows = _report_rows(report, search, status, date_from, date_to)
    stamp = utcnow_iso()[:10]
    log("export", f"Exported {report} report ({format}, {len(rows)} rows)",
        report if report in PLATFORMS else "")
    if format == "csv":
        return Response(to_csv(report, rows), media_type="text/csv",
                        headers={"Content-Disposition":
                                 f'attachment; filename="accountpulse-{report}-{stamp}.csv"'})
    return Response(to_xlsx(report, rows),
                    media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition":
                             f'attachment; filename="accountpulse-{report}-{stamp}.xlsx"'})

# ---------------------------------------------------------------- misc
@app.get("/api/logs")
def logs(limit: int = 200, _u: str = Depends(require_auth)):
    with connect() as c:
        return {"logs": [dict(r) for r in c.execute(
            "SELECT * FROM activity_logs ORDER BY id DESC LIMIT ?", (min(limit, 500),))],
            "history": [dict(r) for r in c.execute(
            "SELECT * FROM verification_history ORDER BY id DESC LIMIT ?", (min(limit, 500),))]}

@app.get("/api/settings")
def get_settings(_u: str = Depends(require_auth)):
    return {"oauth_configured": settings.oauth_configured,
            "redirect_uri": settings.google_redirect_uri,
            "admin_username": settings.admin_username,
            "database": "SQLite", "platforms": PLATFORM_LABELS, "statuses": STATUSES}

SAMPLE = [
    ("demo.seller@gmail.com", "gmail", "Verification Required", "Not Checked"),
    ("shop.owner@gmail.com", "gmail", "Unknown", "Not Checked"),
    ("orders.demo@gmail.com", "gmail", "Disconnected", "Not Checked"),
    ("demo.seller@gmail.com", "amazon", "Verification Required", "Not Checked"),
    ("customer.one@example.com", "amazon", "Unknown", "Not Checked"),
    ("viewer.demo@example.com", "prime", "Verification Required", "Unknown"),
    ("movie.fan@example.com", "prime", "Unknown", "Not Checked"),
]

@app.post("/api/sample/load")
def load_sample(_u: str = Depends(require_auth)):
    now = utcnow_iso(); added = 0
    with connect() as c:
        for email, platform, status, sub in SAMPLE:
            cur = c.execute(
                "INSERT OR IGNORE INTO accounts(email,platform,status,subscription_status,notes,is_sample,created_at,updated_at) "
                "VALUES(?,?,?,?, 'Sample data — replace with real records',1,?,?)",
                (email, platform, status, sub, now, now))
            added += cur.rowcount
    log("import", f"Loaded {added} clearly-labeled sample record(s)")
    return {"added": added}

@app.post("/api/sample/clear")
def clear_sample(_u: str = Depends(require_auth)):
    with connect() as c:
        cur = c.execute("DELETE FROM accounts WHERE is_sample=1")
    log("delete", f"Removed {cur.rowcount} sample record(s)")
    return {"removed": cur.rowcount}

# ---------------------------------------------------------------- frontend
DIST = settings.root / "frontend" / "dist"
if DIST.exists():
    # Mounted last so /api/* routes above always win.
    app.mount("/", StaticFiles(directory=DIST, html=True), name="frontend")
else:
    @app.get("/")
    def index():
        return JSONResponse({"app": "AccountPulse",
                             "note": "Frontend not built yet. Run: cd frontend && npm install && npm run build"})
