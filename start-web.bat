@echo off
title Curio - Nhung kien thuc thu vi moi ngay
cd /d "%~dp0"
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing http://127.0.0.1:3456/api/health -TimeoutSec 1 | Out-Null; exit 0 } catch { exit 1 }"
if %errorlevel% neq 0 (
  start "Daily Curiosity Server" /min cmd /c "node server.js"
  timeout /t 1 /nobreak >nul
)
start "" "http://localhost:3456"
