@echo off
cd /d "%~dp0"
echo Starting Hinglish Caption backend...
call venv\Scripts\activate.bat
uvicorn app.main:app --reload --port 8000
pause
