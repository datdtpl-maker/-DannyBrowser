@echo off
title DannyBrowser Studio
cd /d "%~dp0"
echo Starting DannyBrowser Studio (Unlimited Anti-Detect Browser + AI MCP)...
start "" /b node dist\server.js
timeout /t 2 /nobreak >nul
if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
  start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --app=http://127.0.0.1:45454 --window-size=1400,880
) else (
  start "" http://127.0.0.1:45454
)
