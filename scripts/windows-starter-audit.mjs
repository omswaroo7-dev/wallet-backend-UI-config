import fs from 'node:fs';

const bat = fs.readFileSync('START.bat', 'utf8');
const bootstrap = fs.readFileSync('scripts/wallet-bootstrap.mjs', 'utf8');
const electronDev = fs.readFileSync('scripts/electron-dev.mjs', 'utf8');
const electronMain = fs.readFileSync('electron/main.mjs', 'utf8');
const rendererMain = fs.readFileSync('src/main.js', 'utf8');
const loginView = fs.readFileSync('src/views/LoginView.jsx', 'utf8');
const runtimeConfig = fs.readFileSync('src/config/runtime.ts', 'utf8');
const indexHtml = fs.readFileSync('index.html', 'utf8');
const createWindowStart = electronMain.indexOf('async function createWindow');
const createWindowEnd = electronMain.indexOf('app.whenReady()', createWindowStart);
const createWindowBody = electronMain.slice(createWindowStart, createWindowEnd);
const mainWindowAssignedBeforeNavigation = createWindowBody.indexOf('mainWindow = win') >= 0
  && createWindowBody.indexOf('mainWindow = win') < createWindowBody.indexOf('await win.loadURL');
const readyListenerBeforeNavigation = createWindowBody.indexOf("win.once('ready-to-show'") >= 0
  && createWindowBody.indexOf("win.once('ready-to-show'") < createWindowBody.indexOf('await win.loadURL');
const modernConsoleMessageHandler = /webContents\.on\('console-message',\s*\(details\)\s*=>/.test(electronMain)
  && /String\(details\?\.level \|\| 'info'\)/.test(electronMain);
const deterministicForegroundVisibility = /show:\s*show === true/.test(createWindowBody)
  && /ensureForegroundWindowVisible\(win, 'dom-ready'\)/.test(createWindowBody)
  && /ensureForegroundWindowVisible\(win, 'did-finish-load'\)/.test(createWindowBody)
  && /ensureForegroundWindowVisible\(win, 'navigation-complete'\)/.test(createWindowBody);

const checks = [
  ['START.bat is the single authoritative launcher', /wallet-bootstrap\.mjs/i.test(bat) && !/START-WALLET\.bat/i.test(bat)],
  ['Launcher changes to repository directory', /cd \/d "%~dp0"/i.test(bat)],
  ['Launcher prefers packaged WALLET executable when present', /desktop-dist\\win-unpacked\\WALLET\.exe/i.test(bat)],
  ['Launcher checks Node before source startup', /where node\.exe/i.test(bat)],
  ['Launcher keeps failure terminal visible', /pause/i.test(bat) && /startup-latest\.log/i.test(bat)],
  ['Bootstrap validates Node 22.12+ or 24+', /major === 22 && minor >= 12/.test(bootstrap) && /major >= 24/.test(bootstrap)],
  ['npm is invoked without shell parsing', /npm-cli\.js/.test(bootstrap) && /shell: false/.test(bootstrap)],
  ['Launcher reports npm package source without exposing registry credentials', /config', 'get', 'registry/.test(bootstrap) && /new URL\(String\(registryProbe\.stdout/.test(bootstrap) && /\.hostname/.test(bootstrap)],
  ['Bootstrap checks local Vite Electron TypeScript and Node typings', ['node_modules', 'vite', 'electron', 'typescript', '@types'].every((value) => bootstrap.includes(value))],
  ['Dependency repair validates startup and complete npm trees', /startupDependencyTreeHealthy/.test(bootstrap) && /fullDependencyTreeHealthy/.test(bootstrap) && /npmArgs\(\['ls'/.test(bootstrap)],
  ['Guardian TypeScript is an explicit build stage', /compileGuardian/.test(bootstrap) && /guardian:build/.test(bootstrap)],
  ['Frontend typecheck blocks broken renderer launch', /frontendPreflight/.test(bootstrap) && /typecheck/.test(bootstrap)],
  ['Electron dev waits for Vite readiness', /frontendReady/.test(electronDev) && /if \(!frontendReady\)/.test(electronDev)],
  ['Cold-start renderer graph is warmed before Electron', /warmRendererGraph/.test(electronDev) && electronDev.indexOf('await warmRendererGraph') < electronDev.indexOf('electron = spawn')],
  ['Runtime retry preserves Vite optimized dependency cache', !/rmSync\(path\.join\(root, 'node_modules', '\.vite'\)/.test(bootstrap)],
  ['npm progress is in-process, indeterminate, and does not use PowerShell', /createNpmProgress/.test(bootstrap) && /readline\.clearLine/.test(bootstrap) && /Activity indicator - npm does not expose exact registry percentage/.test(bootstrap) && !/powershell\.exe|npm-activity-progress\.ps1/i.test(bootstrap)],
  ['npm progress redraw never overwrites authoritative child exit code', /const childExitCode = normalizeExitCode\(code\)/.test(bootstrap) && /progress\?\.stop\(\{ success: childExitCode === 0 \}\)/.test(bootstrap)],
  ['dependency install checks free disk headroom before npm', /fs\.statfsSync\(root\)/.test(bootstrap) && /MIN_CLEAN_INSTALL_FREE_BYTES/.test(bootstrap) && /MIN_REPAIR_FREE_BYTES/.test(bootstrap)],
  ['ENOSPC stops immediately without a second npm install', /outputLooksLikeNoSpace/.test(bootstrap) && /WALLET stopped without launching a second npm repair/.test(bootstrap) && /Dependency disk space/.test(bootstrap)],
  ['normal startup accepts a verified startup dependency subset', /startupDependencyTreeHealthy/.test(bootstrap) && /optional build\/test tooling may be incomplete/.test(bootstrap)],
  ['partial node_modules is repaired in place before destructive clean install', /modulesExist[\s\S]*\? \['install'/.test(bootstrap) && /Preserve an existing partial tree first/.test(bootstrap)],
  ['Electron dev waits for runtime-ready handshake', /WALLET_DEV_READY_FILE/.test(electronDev) && /WALLET STARTED/.test(electronDev)],
  ['Electron main owns Guardian lifecycle', /startGuardian/.test(electronMain) && /guardianProcess/.test(electronMain)],
  ['Renderer-ready IPC is origin checked', /wallet:renderer-ready/.test(electronMain) && /event\.sender !== mainWindow\.webContents/.test(electronMain)],
  ['Main window is authoritative before renderer navigation', mainWindowAssignedBeforeNavigation],
  ['ready-to-show lifecycle is registered before renderer navigation', readyListenerBeforeNavigation],
  ['Electron 35 console-message API uses the event details object', modernConsoleMessageHandler],
  ['React commit sets a development mount marker', /walletRendererMounted/.test(rendererMain) && /React commit confirmed/.test(rendererMain)],
  ['Electron independently probes the renderer DOM marker', /startRendererDomProbe/.test(electronMain) && /walletRendererMounted/.test(electronMain)],
  ['UI readiness is published before Guardian startup can block it', electronMain.indexOf('writeJsonPrivate(developmentReadyFile(), payload)') >= 0 && electronMain.indexOf('writeJsonPrivate(developmentReadyFile(), payload)') < electronMain.indexOf('void startGuardian().then')],
  ['ready-to-show does not start or stop Guardian during renderer boot', !/win\.once\('ready-to-show',[\s\S]{0,220}syncBackgroundMode\(\)/.test(createWindowBody)],
  ['Foreground window visibility does not depend only on ready-to-show', deterministicForegroundVisibility],
  ['Gmail-specific authentication identity is removed', !/Gmail account|omswaroo7@gmail\.com|VITE_WALLET_ACCOUNT_EMAIL/i.test(loginView + runtimeConfig)],
  ['Meta CSP contains no unsupported frame-ancestors directive', !/frame-ancestors/i.test(indexHtml)],
  ['Public reference-data hosts are explicitly allowed by CSP', ['open.er-api.com','api.frankfurter.dev','query1.finance.yahoo.com','api.worldbank.org'].every((host) => indexHtml.includes(host))],
  ['GGUF absence is non-fatal', /Not installed - WALLET will continue without local GGUF inference/.test(bootstrap)],
];
let failures = 0;
for (const [name, pass] of checks) {
  console.log(`${pass ? '[PASS]' : '[FAIL]'} ${name}`);
  if (!pass) failures++;
}
console.log(`Windows starter audit: ${checks.length - failures}/${checks.length} passed.`);
process.exitCode = failures ? 1 : 0;
