@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22.18 or later to run the LAN server.
) else (
  node host-lan.cjs
)
pause
