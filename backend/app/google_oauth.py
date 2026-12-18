"""Google OAuth 2.0 + Gmail API verification.

Only officially supported flows are used:
- The account owner personally authorizes access on Google's consent screen.
- We never collect Gmail passwords, OTPs, or bypass 2FA.
- A manually added email with no OAuth grant stays "Verification Required";
  we never claim an arbitrary address is active/suspended without evidence
  returned by Google for an authorized account.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlencode

import httpx

from .config import GOOGLE_SCOPES, settings
from .database import update_account, utcnow_iso
from .security import decrypt_token, encrypt_token

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
GMAIL_PROFILE_URL = "https://gmail.googleapis.com/gmail/v1/users/me/profile"


def build_auth_url(state: str, email_hint: str = "") -> str:
    params = {
        "client_id": settings.google_client_id,
        "redirect_uri": settings.google_redirect_uri,
        "response_type": "code",
        "scope": " ".join(GOOGLE_SCOPES),
        "access_type": "offline",       # ask for a refresh token
        "prompt": "consent",            # ensure refresh token is issued
        "include_granted_scopes": "true",
        "state": state,
    }
    if email_hint:
        params["login_hint"] = email_hint
    return f"{AUTH_URL}?{urlencode(params)}"


def exchange_code(code: str) -> dict[str, Any]:
    resp = httpx.post(
        TOKEN_URL,
        data={
            "code": code,
            "client_id": settings.google_client_id,
            "client_secret": settings.google_client_secret,
            "redirect_uri": settings.google_redirect_uri,
            "grant_type": "authorization_code",
        },
        timeout=30,
    )
    resp.raise_for_status()
    return resp.json()


def fetch_userinfo(access_token: str) -> dict[str, Any]:
    resp = httpx.get(
        USERINFO_URL,
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=30,
    )
    resp.raise_for_status()
    return resp.json()


def fetch_gmail_profile(access_token: str) -> httpx.Response:
    return httpx.get(
        GMAIL_PROFILE_URL,
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=30,
    )


def revoke_token(token: str) -> bool:
    if not token:
        return False
    try:
        resp = httpx.post(REVOKE_URL, data={"token": token}, timeout=30)
        return resp.status_code == 200
    except httpx.HTTPError:
        return False


def _expiry_iso(expires_in: int | None) -> str:
    seconds = int(expires_in or 3600)
    return (datetime.now(timezone.utc) + timedelta(seconds=seconds)).isoformat(
        timespec="seconds"
    )


def store_tokens(account_id: int, token_data: dict[str, Any], keep_refresh: str = "") -> None:
    refresh = token_data.get("refresh_token") or keep_refresh
    update_account(
        account_id,
        access_token_enc=encrypt_token(token_data.get("access_token", "")),
        refresh_token_enc=encrypt_token(refresh),
        token_expiry=_expiry_iso(token_data.get("expires_in")),
        scopes=token_data.get("scope", ""),
    )


def _access_token_expired(row) -> bool:
    expiry = row["token_expiry"]
    if not expiry:
        return True
    try:
        exp = datetime.fromisoformat(expiry)
    except ValueError:
        return True
    return datetime.now(timezone.utc) >= exp - timedelta(seconds=60)


def _refresh_access_token(row) -> tuple[str, str]:
    """Returns (access_token, error). error is '' on success."""
    refresh = decrypt_token(row["refresh_token_enc"])
    if not refresh:
        return "", "No refresh token stored. Reconnect the account via Google OAuth."
    try:
        resp = httpx.post(
            TOKEN_URL,
            data={
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "refresh_token": refresh,
                "grant_type": "refresh_token",
            },
            timeout=30,
        )
    except httpx.HTTPError as exc:
        return "", f"Network error while refreshing token: {exc}"
    if resp.status_code != 200:
        detail = ""
        try:
            detail = resp.json().get("error", "")
        except Exception:
            detail = resp.text[:200]
        return "", f"Token refresh failed ({detail or resp.status_code})."
    data = resp.json()
    store_tokens(row["id"], data, keep_refresh=refresh)
    return data.get("access_token", ""), ""


def verify_account(row) -> dict[str, str]:
    """Verify one account against Google. Returns {status, error_details}."""
    account_id = row["id"]
    now = utcnow_iso()

    if not settings.oauth_configured:
        result = {
            "status": "Unknown",
            "error_details": "Google OAuth is not configured yet (see Settings / README).",
        }
        update_account(account_id, last_checked=now, **result)
        return result

    has_token = bool(row["refresh_token_enc"] or row["access_token_enc"])
    if not has_token:
        result = {
            "status": "Verification Required",
            "error_details": "Not connected via Google OAuth yet. "
            "Click Connect and authorize this account on Google's consent screen.",
        }
        update_account(account_id, last_checked=now, **result)
        return result

    access_token = decrypt_token(row["access_token_enc"])
    if not access_token or _access_token_expired(row):
        access_token, error = _refresh_access_token(row)
        if error:
            status = (
                "Authorization Expired"
                if "invalid_grant" in error or "No refresh token" in error
                else "Unknown"
            )
            result = {"status": status, "error_details": error}
            update_account(account_id, last_checked=now, **result)
            return result

    try:
        resp = fetch_gmail_profile(access_token)
        if resp.status_code == 401:
            # Access token rejected -> one refresh attempt, then give up honestly.
            access_token, error = _refresh_access_token(row)
            if error:
                result = {"status": "Authorization Expired", "error_details": error}
                update_account(account_id, last_checked=now, **result)
                return result
            resp = fetch_gmail_profile(access_token)
    except httpx.HTTPError as exc:
        result = {"status": "Unknown", "error_details": f"Network error: {exc}"}
        update_account(account_id, last_checked=now, **result)
        return result

    if resp.status_code == 200:
        profile = resp.json()
        result = {"status": "Connected", "error_details": ""}
        update_account(
            account_id,
            last_checked=now,
            email=(profile.get("emailAddress") or row["email"]).lower(),
            **result,
        )
        return result
    if resp.status_code == 403:
        result = {
            "status": "Verification Required",
            "error_details": "Google returned 403 for the Gmail API. The grant may "
            "lack the gmail.metadata scope, or Gmail API is not enabled for the project.",
        }
    elif resp.status_code == 401:
        result = {
            "status": "Authorization Expired",
            "error_details": "Google rejected the access token (401). Reconnect the account.",
        }
    else:
        result = {
            "status": "Unknown",
            "error_details": f"Gmail API returned HTTP {resp.status_code}: {resp.text[:200]}",
        }
    update_account(account_id, last_checked=now, **result)
    return result
