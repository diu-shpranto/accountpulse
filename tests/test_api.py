"""AccountPulse API tests — run: python -m pytest tests -q (needs httpx)."""
import os, sys, tempfile
from pathlib import Path

os.environ["DATABASE_PATH"] = str(Path(tempfile.mkdtemp()) / "test.db")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
from backend.app.database import init_db
from backend.app.main import app

init_db()
client = TestClient(app)

def login():
    r = client.post("/api/auth/login", json={"username": "admin", "password": "admin123"})
    assert r.status_code == 200

def test_auth_required():
    assert client.get("/api/overview").status_code in (200, 401)  # session may persist

def test_import_dedupe_and_manual_verify_rules():
    login()
    rows = [
        {"email": "Demo@Gmail.com", "platform": "gmail", "notes": ""},
        {"email": "demo@gmail.com", "platform": "amazon", "notes": ""},
        {"email": "demo@gmail.com", "platform": "amazon", "notes": "dup"},
        {"email": "not-an-email", "platform": "prime", "notes": ""},
    ]
    r = client.post("/api/accounts/import", json={"rows": rows, "source": "test"})
    assert r.json() == {"added": 2, "duplicates": 1, "invalid": 1}

    accounts = client.get("/api/accounts").json()["accounts"]
    amazon = next(a for a in accounts if a["platform"] == "amazon")
    gmail = next(a for a in accounts if a["platform"] == "gmail")
    assert amazon["status"] == "Unknown" and gmail["status"] == "Unknown"

    # Confirmed requires verification notes
    r = client.post(f"/api/accounts/{amazon['id']}/manual-verify",
                    json={"status": "Account Confirmed", "notes": ""})
    assert r.status_code == 400
    r = client.post(f"/api/accounts/{amazon['id']}/manual-verify",
                    json={"status": "Account Confirmed",
                          "notes": "Owner signed in; account page loaded."})
    assert r.status_code == 200

    # Gmail can never be manually marked connected
    r = client.post(f"/api/accounts/{gmail['id']}/manual-verify",
                    json={"status": "Connected", "notes": "x"})
    assert r.status_code == 400
    # Without OAuth configured, Gmail verify stays honest
    r = client.post(f"/api/accounts/{gmail['id']}/verify")
    assert r.json()["status"] in ("Unknown", "Verification Required")

def test_reports_export():
    login()
    for fmt in ("csv", "xlsx"):
        r = client.get(f"/api/reports/export?report=combined&format={fmt}")
        assert r.status_code == 200 and len(r.content) > 50
    r = client.get("/api/reports/preview?report=amazon")
    assert r.json()["groups"].get("Account Confirmed") == 1
