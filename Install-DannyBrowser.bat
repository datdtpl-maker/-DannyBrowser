@echo off
setlocal
title Cai Dat DannyBrowser Studio (Unlimited Anti-Detect Browser)
echo ============================================================
echo   CAI DAT DANNYBROWSER STUDIO - UNLIMITED ANTI-DETECT APP
echo ============================================================
echo.

set "INSTALL_DIR=C:\DannyBrowser"
if not exist "%INSTALL_DIR%" (
  echo [!] Khong tim thay thu muc %INSTALL_DIR%.
  pause
  exit /b 1
)

cd /d "%INSTALL_DIR%"
if not exist "node_modules" (
  echo [1/4] Dang cai dat thu vien Node.js...
  call npm install --no-audit --no-fund
) else (
  echo [1/4] Thu vien Node.js da san sang.
)

echo [2/4] Dang bien dich he thong DannyBrowser Studio...
call npm run build
if errorlevel 1 (
  echo [LOI] Bien dich that bai!
  pause
  exit /b 1
)

echo [3/4] Dang tao Shortcut tren Desktop va Start Menu...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $lnk1 = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\DannyBrowser Studio.lnk'); $lnk1.TargetPath = 'wscript.exe'; $lnk1.Arguments = '\"C:\DannyBrowser\start-danny-browser.vbs\"'; $lnk1.WorkingDirectory = 'C:\DannyBrowser'; $lnk1.Description = 'DannyBrowser Studio - Anti-Detect Browser & AI Workflow'; $lnk1.IconLocation = 'C:\Program Files\Google\Chrome\Application\chrome.exe,0'; $lnk1.Save(); $lnk2 = $ws.CreateShortcut([Environment]::GetFolderPath('Programs') + '\DannyBrowser Studio.lnk'); $lnk2.TargetPath = 'wscript.exe'; $lnk2.Arguments = '\"C:\DannyBrowser\start-danny-browser.vbs\"'; $lnk2.WorkingDirectory = 'C:\DannyBrowser'; $lnk2.Description = 'DannyBrowser Studio - Anti-Detect Browser & AI Workflow'; $lnk2.IconLocation = 'C:\Program Files\Google\Chrome\Application\chrome.exe,0'; $lnk2.Save();"

echo [4/4] Dang khoi dong DannyBrowser Studio (http://127.0.0.1:45454)...
start "" wscript.exe "%INSTALL_DIR%\start-danny-browser.vbs"

echo.
echo ============================================================
echo   HOAN TAT! Da tao icon "DannyBrowser Studio" tren Desktop.
echo   Mo giao dien tai: http://127.0.0.1:45454
echo   Cong MCP AI Agent: http://127.0.0.1:45454/mcp
echo ============================================================
ping -n 3 127.0.0.1 >nul
endlocal
