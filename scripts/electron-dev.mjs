import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { warmRendererGraph } from './vite-renderer-warmup.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viteEntry = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const electronCli = path.join(root, 'node_modules', 'electron', 'cli.js');
const guardianEntry = path.join(root, 'guardian', 'dist', 'src', 'main.js');
if (!fs.existsSync(viteEntry) || !fs.existsSync(electronCli)) throw new Error('Electron development dependencies are missing. Run START.bat or npm install first.');
if (!fs.existsSync(guardianEntry)) throw new Error('Guardian build output is missing. START.bat must complete the Guardian TypeScript build before Electron starts.');

const runtimeDir = path.join(root, '.wallet-runtime');
fs.mkdirSync(runtimeDir, { recursive: true });
const readyFile = path.join(runtimeDir, `electron-dev-ready-${process.pid}.json`);
try { fs.unlinkSync(readyFile); } catch {}

const portAvailable = (port) => new Promise((resolve) => {
  const server = net.createServer();
  server.once('error', () => resolve(false));
  server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
});

let port = 5173;
while (port < 5193 && !(await portAvailable(port))) port += 1;
if (port >= 5193) throw new Error('No frontend development port is available between 5173 and 5192.');
const url = `http://127.0.0.1:${port}/`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let vite;
let electron;
let shuttingDown = false;
const cleanupReadyFile = () => { try { fs.unlinkSync(readyFile); } catch {} };

function terminateChildTree(child, signal = 'SIGTERM') {
  if (!child || child.exitCode !== null || !child.pid) return;
  if (process.platform === 'win32') {
    try {
      spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      return;
    } catch {}
  }
  try { child.kill(signal); } catch {}
}

const shutdown = (signal = 'SIGTERM') => {
  if (shuttingDown) return;
  shuttingDown = true;
  cleanupReadyFile();
  terminateChildTree(electron, signal);
  terminateChildTree(vite, signal);
};

vite = spawn(process.execPath, [viteEntry, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'inherit' });
let frontendReady = false;
for (let i = 0; i < 120; i += 1) {
  if (vite.exitCode !== null) break;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(500) });
    if (response.ok) { frontendReady = true; break; }
  } catch {}
  await sleep(100);
}
if (!frontendReady) {
  shutdown();
  throw new Error(`Vite did not become ready at ${url}.`);
}

console.log(`[OK] Frontend server ready on ${url}`);
console.log('[CHECK] Warming first-launch renderer modules...');
let warmup;
try {
  warmup = await warmRendererGraph(url);
} catch (error) {
  shutdown();
  throw new Error(`Vite became reachable, but the WALLET renderer could not be prepared for a cold Electron launch: ${error instanceof Error ? error.message : error}`);
}
console.log(`[OK] Renderer module graph ready · ${warmup.fetched} modules · ${warmup.elapsedMs} ms`);
electron = spawn(process.execPath, [electronCli, '.'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    WALLET_DEV_SERVER_URL: url,
    WALLET_DEV_READY_FILE: readyFile,
    WALLET_DEV_SUPERVISOR_PID: String(process.pid),
    WALLET_LAUNCH_SUPERVISOR_PID: String(process.pid),
  },
});

let readiness;
for (let i = 0; i < 150; i += 1) {
  if (electron.exitCode !== null) break;
  if (fs.existsSync(readyFile)) {
    try { readiness = JSON.parse(fs.readFileSync(readyFile, 'utf8')); break; } catch {}
  }
  await new Promise((resolve) => setTimeout(resolve, 100));
}
cleanupReadyFile();

if (readiness?.userClosed === true) {
  // Closing the WALLET window during cold startup is a user-requested shutdown,
  // not a failed boot. Return success so wallet-bootstrap never opens a second
  // Electron window through its one-time recovery path.
  shuttingDown = true;
  terminateChildTree(vite, 'SIGTERM');
  if (electron.exitCode === null) terminateChildTree(electron, 'SIGTERM');
  console.log('[OK] WALLET window closed by user; development session stopped.');
  process.exit(0);
}

if (!readiness?.walletReady) {
  const reason = readiness?.error || 'Electron loaded the document, but neither the React commit marker nor the renderer IPC handshake proved a mounted UI before timeout.';
  shutdown();
  throw new Error(reason);
}

console.log('');
console.log('============================================================');
console.log(' WALLET STARTED');
console.log('============================================================');
console.log('');
console.log('Electron:');
console.log('Running');
console.log('');
console.log('Guardian:');
console.log(readiness.guardianStatus === 'starting' ? 'Starting in Electron main process' : `Running on ${readiness.guardian?.bind || '127.0.0.1'}`);
console.log('');
console.log('Frontend:');
console.log(`Running on ${url}`);
console.log('');
console.log('Wallet AI model:');
console.log(readiness.modelStatus === 'ready' ? 'Ready' : readiness.modelStatus === 'missing' ? 'Not installed' : String(readiness.modelStatus || 'Unknown'));
console.log('');
console.log('Financial backend:');
console.log(process.env.VITE_WALLET_API_BASE_URL ? 'Configured' : 'Not configured');
console.log('');
console.log('Development runtime:');
console.log('Ready');
console.log('============================================================');
console.log('');

electron.on('exit', (code) => {
  // The Electron window owns the foreground development session. Once the user
  // closes WALLET, Vite is stopped and this supervisor returns to START.bat,
  // which lets the terminal close naturally with the same exit status.
  terminateChildTree(vite, 'SIGTERM');
  cleanupReadyFile();
  process.exitCode = code ?? 0;
});
vite.on('exit', (code) => {
  // A dead renderer server cannot leave a headless Electron process behind.
  if (!shuttingDown && electron.exitCode === null) terminateChildTree(electron, 'SIGTERM');
  if (!shuttingDown && code !== 0) process.exitCode = code ?? 1;
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => shutdown(signal));
process.once('exit', () => {
  cleanupReadyFile();
  terminateChildTree(electron, 'SIGTERM');
  terminateChildTree(vite, 'SIGTERM');
});
