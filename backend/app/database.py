"""SQLite storage. Passwords and OTPs are never stored anywhere."""
from __future__ import annotations
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from .config import settings

def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")

def connect() -> sqlite3.Connection:
    Path(settings.database_path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(settings.database_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    return conn

SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  platform TEXT NOT NULL CHECK(platform IN ('gmail','amazon','prime')),
  status TEXT NOT NULL DEFAULT 'Unknown',
  subscription_status TEXT NOT NULL DEFAULT 'Not Checked',
  notes TEXT NOT NULL DEFAULT '',
  verification_notes TEXT NOT NULL DEFAULT '',
  error_details TEXT NOT NULL DEFAULT '',
  last_checked TEXT,
  access_token_enc TEXT NOT NULL DEFAULT '',
  refresh_token_enc TEXT NOT NULL DEFAULT '',
  token_expiry TEXT,
  scopes TEXT NOT NULL DEFAULT '',
  is_sample INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(email, platform)
);
CREATE TABLE IF NOT EXISTS activity_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL, platform TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS verification_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER, email TEXT NOT NULL, platform TEXT NOT NULL,
  status TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS import_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL, total INTEGER NOT NULL, added INTEGER NOT NULL,
  duplicates INTEGER NOT NULL, invalid INTEGER NOT NULL, created_at TEXT NOT NULL
);
"""

def init_db() -> None:
    with connect() as c:
        c.executescript(SCHEMA)

def log(event_type: str, message: str, platform: str = "") -> None:
    with connect() as c:
        c.execute("INSERT INTO activity_logs(event_type,platform,message,created_at) VALUES(?,?,?,?)",
                  (event_type, platform, message, utcnow_iso()))

def record_verification(account_id, email, platform, status, notes="") -> None:
    with connect() as c:
        c.execute("INSERT INTO verification_history(account_id,email,platform,status,notes,created_at) VALUES(?,?,?,?,?,?)",
                  (account_id, email, platform, status, notes, utcnow_iso()))

def update_account(account_id: int, **fields) -> None:
    if not fields:
        return
    fields["updated_at"] = utcnow_iso()
    cols = ", ".join(f"{k}=?" for k in fields)
    with connect() as c:
        c.execute(f"UPDATE accounts SET {cols} WHERE id=?", (*fields.values(), account_id))

def get_account(account_id: int):
    with connect() as c:
        return c.execute("SELECT * FROM accounts WHERE id=?", (account_id,)).fetchone()

def public_account(row) -> dict:
    d = dict(row)
    for k in ("access_token_enc", "refresh_token_enc"):
        d.pop(k, None)
    d["has_oauth_token"] = bool(row["refresh_token_enc"] or row["access_token_enc"])
    d["is_sample"] = bool(d["is_sample"])
    return d
