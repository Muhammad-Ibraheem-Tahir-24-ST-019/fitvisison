@echo off
title FitVision - Stop All Services

echo ========================================================
echo   Stopping FitVision and Local Services
echo ========================================================
echo.

echo [1/2] Stopping FitVision web server on port 8000...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$conns = Get-NetTCPConnection -LocalPort 8000 -ErrorAction SilentlyContinue; if ($conns) { $conns | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }; Write-Host '[FitVision] Server on port 8000 stopped.' } else { Write-Host '[FitVision] No active server found on port 8000.' }"

echo [2/2] Cleaning up FitVision background processes...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process -Filter \"Name = 'python.exe'\" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like '*server.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"

echo.
echo ========================================================
echo   FitVision services have been stopped cleanly.
echo ========================================================
timeout /t 2 >nul
exit /b 0
