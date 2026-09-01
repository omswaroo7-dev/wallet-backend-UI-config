@echo off
setlocal enabledelayedexpansion

title WALLET CORE BACKEND LAUNCHER

echo ============================================================
echo  WALLET BACKEND LAUNCHER
echo ============================================================
echo.

node --import tsx/esm scripts/backend-bootstrap.mjs

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERROR] Backend bootstrap failed with exit code %ERRORLEVEL%.
    pause
    exit /b %ERRORLEVEL%
)

endlocal
