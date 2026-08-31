@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title WALLET

rem WALLET has one authoritative Windows launcher.
rem Legacy START-WALLET / REPAIR / DIAGNOSE entry points were removed to prevent drift.

set "PACKAGED_EXE=%~dp0desktop-dist\win-unpacked\WALLET.exe"
if exist "%PACKAGED_EXE%" (
  start "" "%PACKAGED_EXE%"
  exit /b 0
)

where node.exe >nul 2>nul
if errorlevel 1 goto :node_missing

set "MODE=start"
if /I "%~1"=="--repair" set "MODE=repair"
if /I "%~1"=="--doctor" set "MODE=doctor"
if /I "%~1"=="--verify" set "MODE=verify"

node.exe "%~dp0scripts\wallet-bootstrap.mjs" %MODE%
set "WALLET_EXIT=%ERRORLEVEL%"
if "%WALLET_EXIT%"=="0" exit /b 0

echo.
echo WALLET did not start successfully.
echo The complete report is saved in logs\startup-latest.log.
echo.
pause
exit /b %WALLET_EXIT%

:node_missing
echo ============================================================
echo  WALLET STARTUP FAILED
echo ============================================================
echo.
echo Source/development tree detected, but Node.js is not installed.
echo The final packaged WALLET.exe does not require system Node.js.
echo Development requires Node.js 22.12+ or Node.js 24+.
echo.
pause
exit /b 1
