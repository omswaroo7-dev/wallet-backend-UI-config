@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title WALLET Portable EXE Builder

echo ============================================================
echo  WALLET - PORTABLE SINGLE EXE BUILD
echo ============================================================
echo.
where node.exe >nul 2>nul
if errorlevel 1 goto :node_missing

call npm.cmd run release:portable
set "BUILD_EXIT=%ERRORLEVEL%"
if not "%BUILD_EXIT%"=="0" goto :failed

echo.
echo [OK] Portable WALLET build completed.
echo      Expected artifact: desktop-dist\WALLET-x64-Portable.exe
echo.
pause
exit /b 0

:node_missing
echo [ERROR] Node.js is required to build the source project.
echo         The generated portable EXE itself is self-contained.
echo.
pause
exit /b 1

:failed
echo.
echo [ERROR] Portable build failed with exit code %BUILD_EXIT%.
echo.
pause
exit /b %BUILD_EXIT%
