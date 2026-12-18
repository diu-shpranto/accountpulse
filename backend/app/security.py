"""Encrypted OAuth tokens at rest + signed session / OAuth-state tokens."""
from __future__ import annotations
import base64, hashlib, hmac
from cryptography.fernet import Fernet, InvalidToken
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from .config import settings

def _fernet() -> Fernet:
    key = settings.encryption_key.strip()
    if key:
        try:
            return Fernet(key.encode())
        except Exception:
            pass
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(settings.secret_key.encode()).digest()))

def encrypt_token(plain: str) -> str:
    return _fernet().encrypt(plain.encode()).decode() if plain else ""

def decrypt_token(cipher: str) -> str:
    if not cipher:
        return ""
    try:
        return _fernet().decrypt(cipher.encode()).decode()
    except (InvalidToken, Exception):
        return ""

_session = URLSafeTimedSerializer(settings.secret_key, salt="accountpulse-session")
_state = URLSafeTimedSerializer(settings.secret_key, salt="accountpulse-oauth-state")

def create_session_token(username: str) -> str:
    return _session.dumps({"u": username})

def read_session_token(token: str) -> str | None:
    try:
        return _session.loads(token, max_age=settings.session_max_age).get("u")
    except (BadSignature, SignatureExpired, Exception):
        return None

def create_oauth_state(email_hint: str) -> str:
    return _state.dumps({"email": email_hint})

def read_oauth_state(state: str) -> str | None:
    try:
        return _state.loads(state, max_age=600).get("email", "")
    except (BadSignature, SignatureExpired, Exception):
        return None

def check_admin_credentials(username: str, password: str) -> bool:
    return hmac.compare_digest(username, settings.admin_username) and \
        hmac.compare_digest(password, settings.admin_password)
