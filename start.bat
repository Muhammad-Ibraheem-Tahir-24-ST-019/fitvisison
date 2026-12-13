@echo off
setlocal enabledelayedexpansion
title FitVision - Workout Form Corrector

echo ========================================================
echo   FitVision - Real-Time Workout Form Corrector
echo   Department of Software Engineering Technology (PTUT)
echo   Project PTUT-PRJ-053
echo ========================================================
echo.

:: 1. Navigate to directory where server.py lives
cd /d "%~dp0"
if exist "FitVision\server.py" (
    cd /d "%~dp0FitVision"
)

:: 2. Check and start Local Ollama in background if available
echo [1/3] Checking Local AI and Ollama service...
netstat -ano | findstr :11434 >nul 2>&1
if %errorlevel% equ 0 (
    echo [FitVision] Local Ollama is active on http://127.0.0.1:11434
) else (
    set "OLLAMA_EXE="
    where ollama >nul 2>&1 && set "OLLAMA_EXE=ollama"
    if not defined OLLAMA_EXE (
        if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\ollama.exe" (
            set "OLLAMA_EXE=%LOCALAPPDATA%\Microsoft\WinGet\Links\ollama.exe"
        )
    )
    if not defined OLLAMA_EXE (
        for /d %%p in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\*Ollama*") do (
            if exist "%%p\ollama.exe" set "OLLAMA_EXE=%%p\ollama.exe"
        )
    )
    if defined OLLAMA_EXE (
        echo [FitVision] Launching Ollama background server...
        start "Ollama Service" /min "!OLLAMA_EXE!" serve
        timeout /t 2 /nobreak >nul 2>&1
        echo [FitVision] Ollama server launched on http://127.0.0.1:11434
    ) else (
        echo [FitVision] Ollama CLI not detected - built-in offline Local AI Coach will be used.
    )
)

:: 3. Check Python and Virtual Environment
echo [2/3] Checking Python environment...
set "PYTHON_CMD="
if exist ".venv\Scripts\python.exe" (
    set "PYTHON_CMD=.venv\Scripts\python.exe"
) else (
    where py >nul 2>&1 && set "PYTHON_CMD=py"
    if not defined PYTHON_CMD (
        where python >nul 2>&1 && set "PYTHON_CMD=python"
    )
    if not defined PYTHON_CMD (
        echo [ERROR] Python not found. Please install Python 3.11 or newer.
        pause
        exit /b 1
    )
    echo [FitVision] Setting up local virtual environment...
    !PYTHON_CMD! -m venv .venv
    set "PYTHON_CMD=.venv\Scripts\python.exe"
    echo [FitVision] Installing requirements...
    !PYTHON_CMD! -m pip install -r requirements.txt
)

:: 4. Check if FitVision is already running on port 8000
echo [3/3] Starting FitVision local server...
netstat -ano | findstr :8000 | findstr LISTENING >nul 2>&1
if %errorlevel% equ 0 (
    echo [FitVision] Server is already running on port 8000.
) else (
    start "FitVision Web Server" /min "!PYTHON_CMD!" server.py
    timeout /t 2 /nobreak >nul 2>&1
)

:: 5. Open Browser
echo.
echo ========================================================
echo   FitVision is ready at: http://127.0.0.1:8000
echo   - 100%% On-Device Pose Tracking (Zero Cloud Streaming)
echo   - Local AI and Local Ollama Connected
echo   - No Cloud API Key Required (Works 100%% Offline)
echo ========================================================
echo.
echo Opening browser at http://127.0.0.1:8000...
start "" "http://127.0.0.1:8000"

echo.
echo Keep this window open while using FitVision.
echo To shut down all services, double-click stop.bat or press any key below.
echo.
pause
if exist "%~dp0stop.bat" (
    call "%~dp0stop.bat"
) else if exist "%~dp0..\stop.bat" (
    call "%~dp0..\stop.bat"
)
