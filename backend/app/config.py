"""AccountPulse configuration (environment / .env)."""
from __future__ import annotations
import os
from dataclasses import dataclass
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[2]
try:
    from dotenv import load_dotenv
    load_dotenv(_ROOT / ".env")
except Exception:
    pass

PLATFORMS = ["gmail", "amazon", "prime"]
PLATFORM_LABELS = {"gmail": "Gmail", "amazon": "Amazon", "prime": "Prime Video"}
STATUSES = {
    "gmail": ["Connected", "Disconnected", "Authorization Expired", "Verification Required", "Unknown"],
    "amazon": ["Account Confirmed", "Not Confirmed", "Verification Required", "Unknown"],
    "prime": ["Account Confirmed", "Not Confirmed", "Verification Required", "Unknown"],
}
SUBSCRIPTION_STATUSES = ["Active", "Inactive", "Unknown", "Not Checked"]
GOOGLE_SCOPES = ["openid", "email", "profile",
                 "https://www.googleapis.com/auth/gmail.metadata"]

@dataclass(frozen=True)
class Settings:
    app_name: str = "AccountPulse"
    secret_key: str = os.getenv("SECRET_KEY", "dev-only-change-me-in-env")
    encryption_key: str = os.getenv("ENCRYPTION_KEY", "")
    admin_username: str = os.getenv("ADMIN_USERNAME", "admin")
    admin_password: str = os.getenv("ADMIN_PASSWORD", "admin123")
    # On Vercel the filesystem is read-only except /tmp (ephemeral: data
    # resets when the function instance recycles — see README).
    database_path: str = os.getenv(
        "DATABASE_PATH",
        "/tmp/accountpulse.db" if os.getenv("VERCEL") else str(_ROOT / "data" / "accountpulse.db"))
    google_client_id: str = os.getenv("GOOGLE_CLIENT_ID", "")
    google_client_secret: str = os.getenv("GOOGLE_CLIENT_SECRET", "")
    google_redirect_uri: str = os.getenv(
        "GOOGLE_REDIRECT_URI", "http://localhost:8000/api/oauth/callback")
    session_max_age: int = int(os.getenv("SESSION_MAX_AGE", "86400"))
    cookie_secure: bool = os.getenv("COOKIE_SECURE", "false").lower() == "true"
    root: Path = _ROOT

    @property
    def oauth_configured(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)

settings = Settings()
