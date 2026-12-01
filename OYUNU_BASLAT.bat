@echo off
title YENI DUZEN FRP - Antigravity GM Koprusu
cd /d "%~dp0"
echo ==================================================
echo   YENI DUZEN: ISGALIN 20. YILI - HOST BASLATICI
echo ==================================================
echo.
echo Yerel GM koprusu baslatiliyor (http://localhost:3847)...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3847"
node bridge/gm-bridge.mjs
pause
