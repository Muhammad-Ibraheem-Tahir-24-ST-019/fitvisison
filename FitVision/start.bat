@echo off
setlocal
cd /d "%~dp0"
title FitVision - Local Workout Coach
if exist ".venv\Scripts\python.exe" goto setup
where py >nul 2>&1
if errorlevel 1 (
    python -m venv .venv
) else (
    py -3 -m venv .venv
)
if errorlevel 1 goto fail
:setup
".venv\Scripts\python.exe" -c "import fastapi, uvicorn, pydantic" >nul 2>&1
if errorlevel 1 (
    ".venv\Scripts\python.exe" -m pip install -r requirements.txt
    if errorlevel 1 goto fail
)
echo Optional Ollama: run "ollama serve" in a separate terminal and pull qwen2.5:0.5b.
".venv\Scripts\python.exe" launch.py
if errorlevel 1 goto fail
exit /b 0
:fail
echo FitVision could not start. Verify Python 3.11+ and install dependencies with internet once.
pause
exit /b 1
