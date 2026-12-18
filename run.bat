@echo off
chcp 65001 >nul
title AccountPulse
setlocal
cd /d %~dp0
if not exist .env copy .env.example .env >nul

rem --- Find Python (python or py launcher) ---
set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY where py >nul 2>nul && set "PY=py -3"

rem --- No Python? Install it automatically with winget ---
if not defined PY (
  echo Python paowa jayni. Automatic install kora hocche, ektu opekkha koro...
  where winget >nul 2>nul || goto nopython
  winget install -e --id Python.Python.3.12 --silent --accept-source-agreements --accept-package-agreements
  echo.
  echo Python install sesh. Ei window bondho kore run.bat abar double-click koro.
  pause
  exit /b 0
)

rem --- First run: create venv + install packages ---
if not exist .venv (
  echo Prothombar setup hocche, 1-2 minute lagbe...
  %PY% -m venv .venv || goto fail
)
call .venv\Scripts\activate.bat
pip install -q -r requirements.txt || goto fail

rem --- Open browser once the server answers ---
start "" powershell -WindowStyle Hidden -Command "for($i=0;$i -lt 60;$i++){try{Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/api/health | Out-Null; break}catch{Start-Sleep -Milliseconds 500}}; Start-Process http://localhost:8000"

echo.
echo ============================================
echo  AccountPulse cholche: http://localhost:8000
echo  Login: admin / admin123
echo  Bondho korte ei window-te Ctrl+C chapo.
echo ============================================
echo.
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
pause
exit /b 0

:nopython
echo.
echo Python install kora jayni. https://www.python.org/downloads/ theke
echo install koro, "Add python.exe to PATH" tick diye. Tarpor run.bat abar chalao.
pause
exit /b 1

:fail
echo.
echo Setup fail koreche. Internet connection check kore run.bat abar chalao.
pause
exit /b 1
