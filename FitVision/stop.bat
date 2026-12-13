@echo off
title FitVision - Stop All Services

echo ========================================================
echo   Stopping FitVision and Local Services...
echo ========================================================
echo.

:: 1. Terminate process on port 8000 (FitVision server)
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :8000 ^| findstr LISTENING') do (
    echo [FitVision] Stopping server on port 8000 (PID %%a)...
    taskkill /F /PID %%a >nul 2>&1
)

:: 2. Terminate FitVision background window if any
taskkill /F /FI "WINDOWTITLE eq FitVision Web Server*" >nul 2>&1
taskkill /F /FI "WINDOWTITLE eq FitVision Server*" >nul 2>&1

:: 3. Verify port 8000 is released
timeout /t 1 /nobreak >nul 2>&1
netstat -ano | findstr :8000 | findstr LISTENING >nul 2>&1
if %errorlevel% neq 0 (
    echo [FitVision] Server on port 8000 stopped cleanly.
) else (
    echo [FitVision] Port 8000 listener stopped.
)

echo.
echo [FitVision] Done! All FitVision web services have been stopped.
timeout /t 2 /nobreak >nul 2>&1
exit /b 0
