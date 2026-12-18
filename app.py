"""Vercel entrypoint — Vercel detects the FastAPI `app` instance here."""
from backend.app.main import app

__all__ = ["app"]
