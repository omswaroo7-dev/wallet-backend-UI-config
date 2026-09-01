@echo off
setlocal EnableExtensions EnableDelayedExpansion
title WALLET SOURCE COMPRESSOR
cd /d "%~dp0"

set "ROOT=%CD%"
set "ZIP_OUT=%ROOT%\wallet.zip"
set "STAGE="
set "VERIFY="
set "STAGE_NAME=CHECK"

echo.
echo ============================================================
echo  WALLET SOURCE COMPRESSOR
echo ============================================================
echo.

if not exist "%ROOT%\package.json" goto :fail_root
if not exist "%ROOT%\START.bat" goto :fail_root

echo [CHECK] Project root
echo         OK
echo.

echo [SCAN] Source tree
echo        Ready
echo.

echo [CLEAN] Dependencies
echo         Excluded
echo [CLEAN] Build outputs
echo         Excluded
echo [CLEAN] Caches
echo         Excluded
echo [CLEAN] Logs
echo         Excluded
echo [CLEAN] User data
echo         Excluded
echo [CLEAN] GGUF weights
echo         Excluded
echo [CLEAN] Nested copies / IDE / git / archives
echo         Excluded
echo.

set "STAGE_NAME=STAGING"
set "STAGE=%TEMP%\WALLET_COMPRESS_%RANDOM%%RANDOM%"
set "STAGE_WALLET=%STAGE%\WALLET"

if exist "%STAGE%" rmdir /s /q "%STAGE%"
mkdir "%STAGE_WALLET%"
if errorlevel 1 goto :fail

echo [COPY] Clean source staging
robocopy "%ROOT%" "%STAGE_WALLET%" /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XO /FFT ^
  /XD "node_modules" ".npm" "npm-cache" ".pnpm-store" ".yarn" ^
      "dist" "build" "out" "release" "desktop-dist" "coverage" "guardian\dist" ^
      ".vite" ".cache" ".parcel-cache" ".wallet-runtime" ".build-cache" ^
      "tmp" "temp" ".cache-loader" "logs" "crashpad" "Crashpad" ^
      ".git" ".vscode" ".idea" ".vs" ".wallet-compress-temp" ^
      "WALLET_RENDERER_GATE_REBUILT" ^
  /XF "*.log" "npm-debug.log*" "yarn-debug.log*" "yarn-error.log*" "debug.log" ^
      "*.zip" "*.7z" "*.rar" "*.tar" "*.gz" "*.tgz" ^
      "*.dmp" "*.dump" "*.gguf" ^
      "*.sqlite" "*.sqlite3" "*.db" "*.sqlite-shm" "*.sqlite-wal" ^
      "*.exe" "*.dll" "*.pdb" "*.node" ^
      "Thumbs.db" "desktop.ini" ".DS_Store" ".eslintcache" ".gitmodules" ^
      ".env" ".env.local" ".env.production" ".env.development.local" ".env.development" ".env.production.local"

set "RC=%ERRORLEVEL%"
if %RC% GEQ 8 (
  set "ERRMSG=Robocopy failed with exit code %RC%."
  goto :fail
)

rem build\ contains generated output in many projects, but WALLET keeps its
rem electron-builder NSIS source/assets under build\installer. Restore only
rem that controlled source subtree after the broad generated-build exclusion.
if exist "%ROOT%\build\installer\" (
  mkdir "%STAGE_WALLET%\build\installer" >nul 2>nul
  robocopy "%ROOT%\build\installer" "%STAGE_WALLET%\build\installer" /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XO /FFT >nul
  set "INSTALLER_RC=!ERRORLEVEL!"
  if !INSTALLER_RC! GEQ 8 (
    set "ERRMSG=Could not stage build\installer source assets. Robocopy exit code !INSTALLER_RC!."
    goto :fail
  )
)

if not exist "%STAGE_WALLET%\package.json" (
  set "ERRMSG=Staging copy is missing package.json."
  goto :fail
)
if not exist "%STAGE_WALLET%\START.bat" (
  set "ERRMSG=Staging copy is missing START.bat."
  goto :fail
)
if not exist "%STAGE_WALLET%\src\" (
  set "ERRMSG=Staging copy is missing src\."
  goto :fail
)

echo        Ready
echo.

set "STAGE_NAME=SECRET SCAN"
echo [SCAN] Secrets in staged source
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%ROOT%\scripts\source-secret-scan.ps1" -Root "%STAGE_WALLET%"
if errorlevel 1 (
  set "ERRMSG=Possible secret detected in staging. Packaging stopped."
  goto :fail
)
echo.

for /f %%S in ('powershell.exe -NoProfile -Command "[long]((Get-ChildItem -LiteralPath $env:STAGE_WALLET -Recurse -Force -File -ErrorAction SilentlyContinue ^| Measure-Object Length -Sum).Sum)"') do set "STAGE_BYTES=%%S"

set "STAGE_NAME=ZIP"
echo [ZIP] Creating wallet.zip

if exist "%ZIP_OUT%" (
  echo        Removing previous wallet.zip in project root
  del /f /q "%ZIP_OUT%"
  if exist "%ZIP_OUT%" (
    set "ERRMSG=Could not replace existing wallet.zip."
    goto :fail
  )
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "Compress-Archive -Path (Join-Path $env:STAGE 'WALLET') -DestinationPath $env:ZIP_OUT -CompressionLevel Optimal -Force;" ^
  "if (-not (Test-Path -LiteralPath $env:ZIP_OUT)) { throw 'wallet.zip was not created.' }"
if errorlevel 1 (
  set "ERRMSG=Compress-Archive failed."
  goto :fail
)
echo        Done
echo.

set "STAGE_NAME=VERIFY"
echo [VERIFY] Archive
set "VERIFY=%TEMP%\WALLET_VERIFY_%RANDOM%%RANDOM%"
mkdir "%VERIFY%"
if errorlevel 1 goto :fail

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$zip = Get-Item -LiteralPath $env:ZIP_OUT;" ^
  "if ($zip.Length -le 0) { throw 'wallet.zip is empty.' };" ^
  "Add-Type -AssemblyName System.IO.Compression.FileSystem;" ^
  "$archive = [System.IO.Compression.ZipFile]::OpenRead($zip.FullName);" ^
  "try {" ^
  "  $names = $archive.Entries | ForEach-Object { $_.FullName -replace '\\','/' };" ^
  "  $need = @('WALLET/package.json','WALLET/START.bat');" ^
  "  foreach ($n in $need) { if (-not ($names -contains $n) -and -not ($names -contains ($n + '/'))) { throw ('Missing in ZIP: ' + $n) } };" ^
  "  if (-not ($names | Where-Object { $_ -like 'WALLET/src/*' })) { throw 'Missing in ZIP: src/' };" ^
  "  if (Test-Path -LiteralPath (Join-Path $env:ROOT 'electron')) { if (-not ($names | Where-Object { $_ -like 'WALLET/electron/*' })) { throw 'Missing in ZIP: electron/' } };" ^
  "  if (Test-Path -LiteralPath (Join-Path $env:ROOT 'guardian')) { if (-not ($names | Where-Object { $_ -like 'WALLET/guardian/*' })) { throw 'Missing in ZIP: guardian/' } };" ^
  "  if (Test-Path -LiteralPath (Join-Path $env:ROOT 'scripts')) { if (-not ($names | Where-Object { $_ -like 'WALLET/scripts/*' })) { throw 'Missing in ZIP: scripts/' } };" ^
  "  if ($names | Where-Object { $_ -match '(^|/)node_modules(/|$)' }) { throw 'ZIP contains node_modules (forbidden).' };" ^
  "  if ($names | Where-Object { $_ -like '*.gguf' }) { throw 'ZIP contains GGUF weights (forbidden).' };" ^
  "} finally { $archive.Dispose() };" ^
  "Expand-Archive -LiteralPath $zip.FullName -DestinationPath $env:VERIFY -Force;" ^
  "$extracted = Join-Path $env:VERIFY 'WALLET';" ^
  "if (-not (Test-Path -LiteralPath (Join-Path $extracted 'package.json'))) { throw 'Extract test failed: package.json' };" ^
  "if (-not (Test-Path -LiteralPath (Join-Path $extracted 'START.bat'))) { throw 'Extract test failed: START.bat' };" ^
  "if (-not (Test-Path -LiteralPath (Join-Path $extracted 'src'))) { throw 'Extract test failed: src/' };" ^
  "if (-not (Test-Path -LiteralPath (Join-Path $extracted 'build\installer\installer.nsh'))) { throw 'Extract test failed: NSIS installer source/assets' };" ^
  "Write-Host '         Archive structure PASS'"
if errorlevel 1 (
  set "ERRMSG=ZIP verification failed."
  goto :fail
)

echo [SCAN] Secrets in extracted wallet.zip
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%VERIFY%\WALLET\scripts\source-secret-scan.ps1" -Root "%VERIFY%\WALLET"
if errorlevel 1 (
  set "ERRMSG=Possible secret detected in the extracted wallet.zip. Packaging stopped."
  goto :fail
)
echo        PASS
echo.

set "STAGE_NAME=REPORT"
call :cleanup_temps

echo ============================================================
echo  WALLET.ZIP READY
echo ============================================================
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "function Fmt([long]$b) { if ($b -ge 1MB) { '{0:N2} MB' -f ($b/1MB) } elseif ($b -ge 1KB) { '{0:N0} KB' -f ($b/1KB) } else { \"$b bytes\" } };" ^
  "function DirBytes($p) { [long]((Get-ChildItem -LiteralPath $p -Recurse -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum) };" ^
  "$orig = DirBytes $env:ROOT;" ^
  "$zip = Get-Item -LiteralPath $env:ZIP_OUT;" ^
  "$hash = (Get-FileHash -LiteralPath $zip.FullName -Algorithm SHA256).Hash;" ^
  "Write-Host ('Original project size:'); Write-Host ('  ' + (Fmt $orig)); Write-Host '';" ^
  "Write-Host ('Source staging size:'); Write-Host ('  ' + (Fmt ([long]$env:STAGE_BYTES))); Write-Host '';" ^
  "Write-Host ('wallet.zip size:'); Write-Host ('  ' + (Fmt $zip.Length)); Write-Host '';" ^
  "Write-Host 'Size:'; Write-Host (Fmt $zip.Length); Write-Host '';" ^
  "Write-Host 'SHA-256:'; Write-Host $hash; Write-Host '';" ^
  "Write-Host 'Location:'; Write-Host $zip.FullName; Write-Host '';" ^
  "Write-Host 'Files excluded:';" ^
  "Write-Host '  node_modules, caches, dist/build/desktop-dist, logs, git, IDE,';" ^
  "Write-Host '  user databases, secrets, GGUF weights, archives, OS junk,';" ^
  "Write-Host '  nested WALLET_RENDERER_GATE_REBUILT, downloaded *.exe/*.dll';" ^
  "Write-Host '';" ^
  "if ($zip.Length -ge 2MB) {" ^
  "  Add-Type -AssemblyName System.IO.Compression.FileSystem;" ^
  "  $a = [System.IO.Compression.ZipFile]::OpenRead($zip.FullName);" ^
  "  try {" ^
  "    Write-Host 'Largest 20 files in wallet.zip:';" ^
  "    $a.Entries | Where-Object { -not $_.FullName.EndsWith('/') } | Sort-Object Length -Descending | Select-Object -First 20 | ForEach-Object {" ^
  "      $n = $_.FullName -replace '\\','/';" ^
  "      $cls = 'UNKNOWN';" ^
  "      if ($n -match 'WALLET/(src|electron|guardian|scripts|tests|public)/') { $cls = 'REQUIRED SOURCE' }" ^
  "      elseif ($n -match '(package(-lock)?\.json|tsconfig|vite\.config|START\.bat|compress\.bat|index\.html|LICENSE)') { $cls = 'REQUIRED SOURCE' }" ^
  "      elseif ($n -match '\.(png|jpg|jpeg|svg|ico|woff2?|ttf)$') { $cls = 'OPTIONAL ASSET' }" ^
  "      elseif ($n -match '(dist/|\.map$|\.gguf$|\.(exe|dll|pdb|node)$)') { $cls = if ($n -match '\.(gguf|exe|dll|pdb|node)$') {'MODEL/BINARY'} else {'GENERATED'} }" ^
  "      Write-Host ('  ' + (Fmt ([long]$_.Length)).PadRight(12) + '  ' + $cls.PadRight(16) + '  ' + $n)" ^
  "    }" ^
  "  } finally { $a.Dispose() }" ^
  "}"

echo.
echo Press any key to close.
pause >nul
exit /b 0

:fail_root
set "STAGE_NAME=CHECK"
set "ERRMSG=Could not detect WALLET root (need package.json and START.bat)."
goto :fail

:fail
echo.
echo ============================================================
echo  COMPRESSION FAILED
echo ============================================================
echo.
echo Stage:
echo %STAGE_NAME%
echo.
echo Error:
if defined ERRMSG (echo %ERRMSG%) else (echo Unknown error.)
echo.
call :cleanup_temps
echo Press any key to close.
pause >nul
exit /b 1

:cleanup_temps
if defined STAGE if exist "%STAGE%" rmdir /s /q "%STAGE%" 2>nul
if defined VERIFY if exist "%VERIFY%" rmdir /s /q "%VERIFY%" 2>nul
exit /b 0
