#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
[ -f .env ] || cp .env.example .env
[ -d .venv ] || python3 -m venv .venv
. .venv/bin/activate
pip install -q -r requirements.txt
echo "AccountPulse: http://localhost:8000  (login: admin / admin123 — change in .env)"
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
