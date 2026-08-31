import { app, BrowserWindow, dialog, ipcMain, session, Tray, Menu, Notification, powerMonitor, nativeImage, safeStorage, screen } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ensureModelDirectory, replaceInstalledModel } from '../runtime/gguf-manager.mjs';
import { WalletGgufProcess } from '../runtime/gguf-process.mjs';
import { createAutoPayHost } from './autopay-main.mjs';
import { createFontManager } from './font-manager.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
let guardianProcess = null;
let guardianRuntime = null;
let guardianRuntimeFile = '';
let guardianStartPromise = null;
let guardianRestartTimer = null;
let guardianStopRequested = false;
let appQuitting = false;
const guardianCrashes = [];
let walletAiRuntime = null;
let autoPayHost = null;
let fontManager = null;
let mainWindow = null;
let tray = null;
let explicitQuit = false;
let rendererReadyState = null;
let rendererReadyResolved = false;
let developmentReadyPublished = false;
let rendererProbeTimer = null;
let launchSupervisorTimer = null;

function developmentReadyFile() {
  if (!process.env.WALLET_DEV_READY_FILE || app.isPackaged) return '';
  const allowedReadyRoot = `${path.resolve(root, '.wallet-runtime')}${path.sep}`.toLowerCase();
  const readyFile = path.resolve(process.env.WALLET_DEV_READY_FILE);
  return readyFile.toLowerCase().startsWith(allowedReadyRoot) ? readyFile : '';
}

function writeJsonPrivate(file, payload) {
  if (!file) return;
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, JSON.stringify(payload), { mode: 0o600 });
}

function redactLogText(value) {
  return String(value ?? '')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, 'sk-[REDACTED]')
    .replace(/\b(authorization|x-api-key|api[_-]?key|access[_-]?token|refresh[_-]?token|session[_-]?secret|password|pin|otp|cvv|cvc)\b(\s*[:=]\s*)([^\s,;]+)/gi, '$1$2[REDACTED]');
}


function isTrustedRendererUrl(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol === 'file:') return app.isPackaged;
    return !app.isPackaged && url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost');
  } catch { return false; }
}

function assertTrustedIpc(event) {
  const source = event?.senderFrame?.url || event?.sender?.getURL?.() || '';
  if (!isTrustedRendererUrl(source)) throw new Error('Untrusted renderer request.');
}

function launchSupervisorPid() {
  const raw = process.env.WALLET_LAUNCH_SUPERVISOR_PID || process.env.WALLET_DEV_SUPERVISOR_PID || '';
  const pid = Number.parseInt(String(raw), 10);
  return Number.isSafeInteger(pid) && pid > 1 && pid !== process.pid ? pid : 0;
}

function processIsAlive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

function startLaunchSupervisorWatchdog() {
  const supervisorPid = launchSupervisorPid();
  if (!supervisorPid || launchSupervisorTimer) return;
  launchSupervisorTimer = setInterval(() => {
    if (appQuitting) return;
    if (!processIsAlive(supervisorPid)) {
      console.log('[SHUTDOWN] WALLET launcher terminal/supervisor closed; stopping Electron and local services.');
      explicitQuit = true;
      app.quit();
    }
  }, 500);
  launchSupervisorTimer.unref?.();
}

function configurePermissions() {
  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    if (permission !== 'media') return false;
    const mediaTypes = Array.isArray(details?.mediaTypes) ? details.mediaTypes : [];
    return isTrustedRendererUrl(requestingOrigin || webContents?.getURL?.() || '') && mediaTypes.includes('video') && !mediaTypes.includes('audio');
  });
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const mediaTypes = Array.isArray(details?.mediaTypes) ? details.mediaTypes : [];
    callback(permission === 'media' && isTrustedRendererUrl(details?.requestingUrl || webContents.getURL()) && mediaTypes.includes('video') && !mediaTypes.includes('audio'));
  });
}

function guardianEntry() {
  return app.isPackaged ? path.join(process.resourcesPath, 'guardian', 'src', 'main.js') : path.join(root, 'guardian', 'dist', 'src', 'main.js');
}

function ggufHelperPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'native', 'win32-x64', 'llama', 'llama-server.exe')
    : path.join(root, 'runtime', 'native', 'win32-x64', 'llama', 'llama-server.exe');
}

async function waitForGuardian(child, token) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (child.exitCode !== null) throw new Error('Guardian exited before becoming ready.');
    try {
      const payload = JSON.parse(fs.readFileSync(guardianRuntimeFile, 'utf8'));
      if (payload?.token === token && typeof payload?.baseUrl === 'string') {
        const response = await fetch(`${payload.baseUrl}/health`, { headers: { 'x-wallet-guardian-token': token }, cache: 'no-store', signal: AbortSignal.timeout(1000) });
        const body = response.ok ? await response.json() : null;
        if (body?.status === 'ready' && body?.authority === 'intelligence_only' && body?.bind === '127.0.0.1') return payload;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Guardian did not become ready.');
}

function scheduleGuardianRestart() {
  if (appQuitting || guardianStopRequested || guardianRestartTimer || !guardianShouldRun()) return;
  const now = Date.now();
  guardianCrashes.push(now);
  while (guardianCrashes.length && now - guardianCrashes[0] > 300000) guardianCrashes.shift();
  if (guardianCrashes.length > 3) return;
  guardianRestartTimer = setTimeout(() => {
    guardianRestartTimer = null;
    void startGuardian().catch((error) => console.error(`Guardian restart: ${error instanceof Error ? error.message : error}`));
  }, Math.min(5000, guardianCrashes.length * 750));
}

async function startGuardian() {
  guardianStopRequested = false;
  if (guardianRuntime?.baseUrl && guardianProcess?.exitCode === null) return guardianRuntime;
  if (guardianStartPromise) return guardianStartPromise;
  guardianStartPromise = (async () => {
    const entry = guardianEntry();
    if (!fs.existsSync(entry)) throw new Error('Guardian runtime is missing from this WALLET build.');
    const token = crypto.randomBytes(32).toString('base64url');
    const runtimeDir = path.join(app.getPath('userData'), 'runtime');
    guardianRuntimeFile = path.join(runtimeDir, 'guardian.json');
    const databaseFile = path.join(app.getPath('userData'), 'data', 'guardian.sqlite');
    fs.mkdirSync(runtimeDir, { recursive: true, mode: 0o700 });
    fs.mkdirSync(path.dirname(databaseFile), { recursive: true, mode: 0o700 });
    try { fs.unlinkSync(guardianRuntimeFile); } catch {}
    const child = spawn(process.execPath, [entry], {
      cwd: app.getPath('userData'),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        WALLET_GUARDIAN_TOKEN: token,
        WALLET_GUARDIAN_RUNTIME_FILE: guardianRuntimeFile,
        WALLET_GUARDIAN_DB_FILE: databaseFile,
      },
    });
    guardianProcess = child;
    child.stdout?.on('data', (chunk) => process.env.WALLET_DESKTOP_DEBUG === '1' && console.log(redactLogText(String(chunk).trim())));
    child.stderr?.on('data', (chunk) => console.error(`Guardian: ${redactLogText(String(chunk).trim())}`));
    child.once('exit', () => {
      if (guardianProcess === child) { guardianProcess = null; guardianRuntime = null; if (!guardianStopRequested) scheduleGuardianRestart(); }
    });
    guardianRuntime = await waitForGuardian(child, token);
    return guardianRuntime;
  })();
  try { return await guardianStartPromise; } finally { guardianStartPromise = null; }
}

async function guardianRequest(pathname, init = {}) {
  if (!guardianRuntime?.baseUrl || !guardianRuntime?.token) await startGuardian();
  if (!guardianRuntime?.baseUrl || !guardianRuntime?.token) throw new Error('Guardian is unavailable.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(`${guardianRuntime.baseUrl}${pathname}`, {
      ...init,
      signal: controller.signal,
      cache: 'no-store',
      headers: { 'content-type': 'application/json', 'x-wallet-guardian-token': guardianRuntime.token, ...(init.headers || {}) },
    });
    if (!response.ok) throw new Error(`Guardian request failed (${response.status}).`);
    return await response.json();
  } finally { clearTimeout(timer); }
}


function guardianShouldRun() {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) return true;
  const settings = autoPayHost?.settings?.();
  return settings?.backgroundEnabled === true && settings?.guardianMonitoring === true;
}

function stopGuardian() {
  guardianStopRequested = true;
  if (guardianRestartTimer) { clearTimeout(guardianRestartTimer); guardianRestartTimer = null; }
  const child = guardianProcess;
  guardianProcess = null; guardianRuntime = null;
  if (child?.exitCode === null) child.kill('SIGTERM');
  try { if (guardianRuntimeFile && fs.existsSync(guardianRuntimeFile)) fs.unlinkSync(guardianRuntimeFile); } catch {}
}

function cleanWalletId(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 256) throw new Error('Invalid wallet identifier.');
  return value.trim();
}


function trayIconPath() {
  return app.isPackaged ? path.join(process.resourcesPath, 'assets', 'wallet-icon.png') : path.join(root, 'public', 'assets', 'wallet-icon.png');
}

function ensureTray() {
  if (tray || !autoPayHost?.shouldKeepRunning?.()) return;
  let image = nativeImage.createFromPath(trayIconPath());
  if (!image || image.isEmpty()) image = nativeImage.createEmpty();
  tray = new Tray(image.resize({ width: 16, height: 16 }));
  tray.setToolTip('WALLET · Background service');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open WALLET', click: () => { if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.show(); mainWindow.focus(); void startGuardian().catch(() => {}); } else void createWindow({ show: true }); } },
    { label: 'AutoPay scheduler', enabled: false },
    { type: 'separator' },
    { label: 'Quit WALLET', click: () => { explicitQuit = true; app.quit(); } },
  ]));
  tray.on('double-click', () => { mainWindow?.show(); mainWindow?.focus(); });
}

function syncBackgroundMode() {
  if (autoPayHost?.shouldKeepRunning?.()) ensureTray();
  else if (tray) { tray.destroy(); tray = null; }
  if (guardianShouldRun()) void startGuardian().catch((error) => console.error(`Guardian background: ${error instanceof Error ? error.message : error}`));
  else stopGuardian();
}

async function readModelStatusSafe() {
  try {
    const status = walletAiRuntime ? await Promise.race([walletAiRuntime.status(), new Promise((resolve) => setTimeout(() => resolve({ status: 'unknown' }), 1200))]) : { status: 'unknown' };
    return status?.status || 'unknown';
  } catch { return 'unknown'; }
}

function publishDevelopmentFailure(message) {
  if (developmentReadyPublished || app.isPackaged) return;
  writeJsonPrivate(developmentReadyFile(), { walletReady: false, rendererReady: false, error: String(message || 'WALLET renderer did not become ready.') });
}

async function publishDevelopmentReady(source, win) {
  if (developmentReadyPublished || app.isPackaged || !win || win.isDestroyed()) return;
  developmentReadyPublished = true;
  rendererReadyResolved = true;
  rendererReadyState = { state: 'ready', hasUi: true, at: new Date().toISOString(), source };
  if (rendererProbeTimer) { clearInterval(rendererProbeTimer); rendererProbeTimer = null; }
  if (!process.argv.includes('--background')) ensureForegroundWindowVisible(win, `renderer-${source}`);

  // UI readiness must never be blocked by Guardian/model startup. Those local
  // services initialize after the React tree is known to be mounted.
  const modelStatus = await readModelStatusSafe();
  const payload = {
    walletReady: true,
    rendererReady: true,
    rendererSource: source,
    guardianStatus: 'starting',
    modelStatus,
  };
  writeJsonPrivate(developmentReadyFile(), payload);
  if (process.env.WALLET_RUNTIME_SMOKE_FILE) {
    writeJsonPrivate(path.resolve(process.env.WALLET_RUNTIME_SMOKE_FILE), { ...payload, packaged: app.isPackaged });
    setTimeout(() => app.quit(), 300).unref?.();
  }

  // Start Guardian exactly once after the UI is usable. A Guardian failure is
  // reported but cannot terminate the UI-preview/development window.
  void startGuardian().then((guardian) => {
    console.log(`[OK] Guardian ready on ${guardian?.bind || '127.0.0.1'}`);
    syncBackgroundMode();
  }).catch((error) => console.error(`[WARN] Guardian unavailable after UI launch: ${error instanceof Error ? error.message : error}`));
}

function startRendererDomProbe(win) {
  if (app.isPackaged || !developmentReadyFile() || !win || win.isDestroyed()) return;
  let attempts = 0;
  const probe = async () => {
    if (developmentReadyPublished || !win || win.isDestroyed()) {
      if (rendererProbeTimer) { clearInterval(rendererProbeTimer); rendererProbeTimer = null; }
      return;
    }
    attempts += 1;
    try {
      const result = await win.webContents.executeJavaScript(`(() => {
        const root = document.getElementById('root');
        return {
          marker: document.documentElement.dataset.walletRendererMounted === 'true',
          childCount: root ? root.childElementCount : 0,
          textLength: root ? root.textContent.length : 0
        };
      })()`, true);
      if (result?.marker === true || (Number(result?.childCount) > 0 && Number(result?.textLength) > 0)) {
        console.log(`[CHECK] React renderer DOM probe passed: marker=${Boolean(result?.marker)} children=${Number(result?.childCount) || 0}`);
        await publishDevelopmentReady('dom-probe', win);
        return;
      }
    } catch (error) {
      if (attempts === 1) console.warn(`[WARN] Renderer DOM probe not ready: ${error instanceof Error ? error.message : error}`);
    }
    if (attempts >= 100 && !developmentReadyPublished) {
      if (rendererProbeTimer) { clearInterval(rendererProbeTimer); rendererProbeTimer = null; }
      publishDevelopmentFailure('Electron document loaded, but the React root remained empty for 10 seconds.');
    }
  };
  rendererProbeTimer = setInterval(() => void probe(), 100);
  rendererProbeTimer.unref?.();
  void probe();
}

function registerIpc(modelDir) {
  walletAiRuntime = new WalletGgufProcess({
    modelDir,
    helperPath: ggufHelperPath(),
    log: (line) => process.env.WALLET_DESKTOP_DEBUG === '1' && console.log(redactLogText(line)),
  });

  ipcMain.handle('wallet:renderer-ready', async (event, request) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
      throw new Error('Renderer readiness came from an unexpected webContents.');
    }
    assertTrustedIpc(event);
    const details = request?.details && typeof request.details === 'object' ? request.details : {};
    const state = details.state === 'ready' ? 'ready' : 'error';
    const hasUi = details.hasUi === true;
    rendererReadyState = { state, hasUi, at: new Date().toISOString(), source: 'ipc' };
    rendererReadyResolved = true;
    console.log(`[CHECK] React renderer handshake received: state=${state} hasUi=${hasUi}`);
    if (state === 'ready' && hasUi) {
      void publishDevelopmentReady('ipc', mainWindow);
    } else {
      publishDevelopmentFailure('Electron renderer reported an unsuccessful mount.');
    }
    return { accepted: true };
  });


  ipcMain.handle('wallet:guardian', async (event, request) => {
    assertTrustedIpc(event);
    const operation = request?.operation;
    if (operation === 'health') return guardianRequest('/health');
    if (operation === 'ingest') {
      if (!Array.isArray(request.transactions) || request.transactions.length > 1000) throw new Error('Invalid transaction batch.');
      return guardianRequest('/v1/transactions/ingest', { method: 'POST', body: JSON.stringify({ transactions: request.transactions, allowResearch: request.allowResearch === true }) });
    }
    if (operation === 'monitor') return guardianRequest(`/v1/monitor?walletId=${encodeURIComponent(cleanWalletId(request.walletId))}`);
    if (operation === 'timeline') return guardianRequest(`/v1/timeline?walletId=${encodeURIComponent(cleanWalletId(request.walletId))}&limit=${Math.max(1, Math.min(100, Number(request.limit) || 30))}`);
    if (operation === 'moneyMap') return guardianRequest(`/v1/money-map?walletId=${encodeURIComponent(cleanWalletId(request.walletId))}`);
    if (operation === 'clearLocalIntelligence') return guardianRequest(`/v1/privacy/wallet-intelligence?walletId=${encodeURIComponent(cleanWalletId(request.walletId))}`, { method: 'DELETE' });
    if (operation === 'transaction') {
      const walletId = cleanWalletId(request.walletId);
      if (typeof request.transactionId !== 'string' || !request.transactionId || request.transactionId.length > 256) throw new Error('Invalid transaction identifier.');
      return guardianRequest(`/v1/transactions/${encodeURIComponent(request.transactionId)}/intelligence?walletId=${encodeURIComponent(walletId)}`);
    }
    if (operation === 'query') {
      const walletId = cleanWalletId(request.walletId);
      if (typeof request.prompt !== 'string' || !request.prompt.trim() || request.prompt.length > 2000) throw new Error('Invalid Guardian prompt.');
      return guardianRequest('/v1/ai/query', { method: 'POST', body: JSON.stringify({ walletId, prompt: request.prompt.trim() }) });
    }
    throw new Error('Guardian operation is not allowed.');
  });

  ipcMain.handle('wallet:ai', async (event, request) => {
    assertTrustedIpc(event);
    if (request?.operation === 'status') return walletAiRuntime.status();
    if (request?.operation === 'prompt') return walletAiRuntime.prompt(request.prompt);
    if (request?.operation === 'stop') { await walletAiRuntime.stop(); return { stopped: true }; }
    throw new Error('Wallet AI operation is not allowed.');
  });

  ipcMain.handle('wallet:archive-save', async (event, request) => {
    assertTrustedIpc(event);
    if (typeof request?.html !== 'string' || request.html.length < 32 || request.html.length > 12_000_000) throw new Error('Archive content is invalid.');
    const safeDefault = typeof request.defaultName === 'string' && /^WALLET-(?:Archive-\d{4}-\d{2}|Case-[A-Za-z0-9_-]{1,64})\.html$/.test(request.defaultName) ? request.defaultName : 'WALLET-Archive.html';
    const selection = await dialog.showSaveDialog({ title: safeDefault.startsWith('WALLET-Case-') ? 'Save WALLET case package' : 'Save WALLET monthly archive', defaultPath: path.join(app.getPath('documents'), safeDefault), filters: [{ name: 'HTML archive', extensions: ['html'] }], properties: ['createDirectory', 'showOverwriteConfirmation'] });
    if (selection.canceled || !selection.filePath) return { saved: false };
    if (path.extname(selection.filePath).toLowerCase() !== '.html') throw new Error('Archive destination must be an HTML file.');
    fs.writeFileSync(selection.filePath, request.html, { encoding: 'utf8', mode: 0o600 });
    return { saved: true, filename: path.basename(selection.filePath) };
  });


  ipcMain.handle('wallet:fonts', async (event, request) => {
    assertTrustedIpc(event); if (!fontManager) throw new Error('Font manager unavailable.'); const op=String(request?.operation||'');
    if(op==='list')return fontManager.list(); if(op==='import')return fontManager.importFile(); if(op==='download')return fontManager.downloadWebFont(String(request?.fontKey||'')); if(op==='get')return fontManager.getData(String(request?.id||'')); if(op==='rename')return fontManager.rename(String(request?.id||''),String(request?.label||'')); if(op==='remove')return fontManager.remove(String(request?.id||'')); throw new Error('Font operation is not permitted.');
  });

  ipcMain.handle('wallet:autopay', async (event, request) => {
    assertTrustedIpc(event);
    if (!autoPayHost) throw new Error('AutoPay background service is unavailable.');
    return autoPayHost.handle(request || {});
  });

  ipcMain.handle('wallet:gguf', async (event, request) => {
    assertTrustedIpc(event);
    if (request?.operation === 'status' || request?.operation === 'verify') return walletAiRuntime.status();
    if (request?.operation === 'replace') {
      const chosen = await dialog.showOpenDialog({ title: 'Select compatible Wallet AI model package', properties: ['openFile'], filters: [{ name: 'Wallet AI model package', extensions: ['json', 'gguf'] }] });
      if (chosen.canceled || chosen.filePaths.length !== 1) return { status: 'cancelled', message: 'Model replacement cancelled.' };
      await walletAiRuntime.stop();
      return replaceInstalledModel({
        modelDir,
        selectionPath: chosen.filePaths[0],
        validateCandidate: (candidateDir) => walletAiRuntime.validateCandidate(candidateDir),
      });
    }
    throw new Error('GGUF operation is not allowed.');
  });
}

function ensureForegroundWindowVisible(win, reason = 'startup') {
  if (!win || win.isDestroyed()) return false;
  try {
    if (win.isMinimized()) win.restore();
    const displays = screen.getAllDisplays();
    const bounds = win.getBounds();
    const intersects = displays.some((display) => {
      const area = display.workArea;
      return bounds.x < area.x + area.width && bounds.x + bounds.width > area.x && bounds.y < area.y + area.height && bounds.y + bounds.height > area.y;
    });
    if (!intersects) {
      const area = screen.getPrimaryDisplay().workArea;
      const width = Math.min(Math.max(760, bounds.width || 1440), area.width);
      const height = Math.min(Math.max(560, bounds.height || 920), area.height);
      win.setBounds({
        x: Math.round(area.x + (area.width - width) / 2),
        y: Math.round(area.y + (area.height - height) / 2),
        width,
        height,
      });
    }
    if (!win.isVisible()) win.show();
    win.focus();
    win.moveTop?.();
    console.log(`[WINDOW] WALLET visible (${reason}) · visible=${win.isVisible()} · minimized=${win.isMinimized()}`);
    return win.isVisible();
  } catch (error) {
    console.error(`[WINDOW][ERROR] Could not show WALLET window (${reason}): ${error instanceof Error ? error.message : error}`);
    return false;
  }
}

async function createWindow({ show = true } = {}) {
  const win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 760, minHeight: 560,
    show: show === true, backgroundColor: '#080808', title: 'WALLET',
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true },
  });

  // The renderer can complete its first React frame before loadURL() resolves.
  // Make this window authoritative BEFORE navigation so wallet:renderer-ready
  // cannot be rejected by a mainWindow assignment race.
  rendererReadyState = null;
  rendererReadyResolved = false;
  developmentReadyPublished = false;
  if (rendererProbeTimer) { clearInterval(rendererProbeTimer); rendererProbeTimer = null; }
  mainWindow = win;

  win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => { if (!isTrustedRendererUrl(url)) event.preventDefault(); });
  win.webContents.on('preload-error', (_event, preloadPath, error) => {
    console.error(`[ERROR] Electron preload failed: ${path.basename(preloadPath || 'preload')} · ${error?.message || error}`);
  });
  win.webContents.on('did-fail-load', (_event, code, description, validatedUrl, isMainFrame) => {
    if (isMainFrame === false) return;
    console.error(`[ERROR] Electron renderer load failed (${code}): ${description} · ${validatedUrl || 'unknown URL'}`);
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error(`[ERROR] Electron renderer process exited: ${details?.reason || 'unknown'} (${details?.exitCode ?? 'unknown'})`);
  });

  // Electron 35 provides console-message details on the single event object.
  win.webContents.on('console-message', (details) => {
    const level = String(details?.level || 'info').toLowerCase();
    const message = redactLogText(details?.message || 'Renderer console message');
    const line = Number(details?.lineNumber || 0);
    const sourceId = details?.sourceId;
    const source = sourceId ? path.basename(String(sourceId).split('?')[0]) : 'renderer';
    const suffix = line ? ` · ${source}:${line}` : '';
    if (level === 'error') console.error(`[RENDERER][ERROR] ${message}${suffix}`);
    else if (level === 'warning' || level === 'warn') console.warn(`[RENDERER][WARN] ${message}${suffix}`);
    else console.log(`[RENDERER][INFO] ${message}${suffix}`);
  });
  win.webContents.once('did-finish-load', () => {
    console.log(`[OK] Electron renderer document loaded: ${win.webContents.getURL()}`);
    if (show) ensureForegroundWindowVisible(win, 'did-finish-load');
    startRendererDomProbe(win);
  });
  win.webContents.once('dom-ready', () => {
    if (show) ensureForegroundWindowVisible(win, 'dom-ready');
  });

  // Register visibility/lifecycle listeners before navigation. ready-to-show can
  // occur while loadURL() is still resolving.
  win.once('ready-to-show', () => {
    if (show) ensureForegroundWindowVisible(win, 'ready-to-show');
  });
  win.on('close', (event) => {
    const foregroundDevelopment = !app.isPackaged && Boolean(process.env.WALLET_DEV_SERVER_URL);
    const managedForegroundLaunch = Boolean(launchSupervisorPid());
    const explicitBackgroundLaunch = process.platform === 'win32' && process.argv.includes('--background');

    // When WALLET was launched through START.bat, the foreground window and the
    // terminal are one managed session in both source and packaged modes. X is
    // a real quit: Electron, Guardian, Vite (when present) and the launcher all
    // terminate together. It must never become a hidden tray instance.
    if ((foregroundDevelopment || managedForegroundLaunch) && !explicitBackgroundLaunch) {
      if (foregroundDevelopment && !developmentReadyPublished) {
        writeJsonPrivate(developmentReadyFile(), {
          walletReady: false,
          rendererReady: false,
          userClosed: true,
          reason: 'user_closed',
        });
      }
      explicitQuit = true;
      app.quit();
      return;
    }

    // A directly launched packaged WALLET may intentionally remain in the tray only when the user
    // enabled its background AutoPay service. This is never used by START.bat.
    if (!explicitQuit && autoPayHost?.shouldKeepRunning?.()) {
      event.preventDefault();
      win.hide();
      ensureTray();
      syncBackgroundMode();
    }
  });
  win.on('closed', () => { if (mainWindow === win) mainWindow = null; });

  try {
    if (process.env.WALLET_DEV_SERVER_URL) await win.loadURL(process.env.WALLET_DEV_SERVER_URL);
    else await win.loadFile(path.join(root, 'dist', 'index.html'));
    if (show) {
      ensureForegroundWindowVisible(win, 'navigation-complete');
      setTimeout(() => {
        if (!win.isDestroyed() && !win.isVisible()) ensureForegroundWindowVisible(win, 'visibility-watchdog');
      }, 1200).unref?.();
    }
  } catch (error) {
    if (mainWindow === win) mainWindow = null;
    if (!win.isDestroyed()) win.destroy();
    throw error;
  }
  return win;
}

app.whenReady().then(async () => {
  configurePermissions();
  const seedManifest = app.isPackaged ? path.join(process.resourcesPath, 'seed-model', 'model-manifest.json') : path.join(root, 'Wallet GGUF', 'model-manifest.json');
  const modelDir = ensureModelDirectory(path.join(app.getPath('userData'), 'Wallet GGUF'), seedManifest);
  autoPayHost = createAutoPayHost({ app, Notification, powerMonitor, safeStorage, onStateChanged: syncBackgroundMode });
  fontManager = createFontManager({ app, dialog });
  registerIpc(modelDir);
  const backgroundLaunch = process.platform === 'win32' && process.argv.includes('--background') && autoPayHost.shouldKeepRunning();
  startLaunchSupervisorWatchdog();

  // Foreground Guardian startup is owned by the first real renderer/Guardian
  // request. This removes the old hidden-window start/stop/restart race that
  // could create two Guardian PIDs during a single launch.
  await createWindow({ show: !backgroundLaunch });
  if (backgroundLaunch) syncBackgroundMode();

  // Development/runtime readiness is written only after the sandboxed renderer
  // sends the allowlisted wallet:renderer-ready handshake from a mounted React tree.
  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) await createWindow({ show: true });
    else {
      mainWindow?.show();
      mainWindow?.focus();
      syncBackgroundMode();
    }
  });
});

app.on('window-all-closed', () => {
  const foregroundDevelopment = !app.isPackaged && Boolean(process.env.WALLET_DEV_SERVER_URL);
  const managedForegroundLaunch = Boolean(launchSupervisorPid());
  if (foregroundDevelopment || managedForegroundLaunch || (process.platform !== 'darwin' && !autoPayHost?.shouldKeepRunning?.())) app.quit();
});
app.on('before-quit', () => {
  appQuitting = true; explicitQuit = true;
  if (launchSupervisorTimer) { clearInterval(launchSupervisorTimer); launchSupervisorTimer = null; }
  autoPayHost?.stop?.();
  if (tray) { tray.destroy(); tray = null; }
  stopGuardian();
  void walletAiRuntime?.stop?.();
  try { if (guardianRuntimeFile && fs.existsSync(guardianRuntimeFile)) fs.unlinkSync(guardianRuntimeFile); } catch {}
});
