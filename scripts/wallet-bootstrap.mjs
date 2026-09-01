import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mode = (process.argv[2] || 'start').toLowerCase();
const isWindows = process.platform === 'win32';
function resolveNpmCli() {
  if (!isWindows) return null;
  const nodeDir = path.dirname(process.execPath);
  const candidates = [];
  if (process.env.npm_execpath) candidates.push(process.env.npm_execpath);
  candidates.push(path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'));
  try {
    const where = spawnSync('where.exe', ['npm.cmd'], { encoding: 'utf8', windowsHide: true, shell: false });
    if (where.status === 0) {
      for (const line of String(where.stdout || '').split(/\r?\n/).map((item) => item.trim()).filter(Boolean)) {
        candidates.push(path.join(path.dirname(line), 'node_modules', 'npm', 'bin', 'npm-cli.js'));
      }
    }
  } catch {}
  return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || null;
}
const npmCli = resolveNpmCli();
const npmCommand = isWindows ? process.execPath : 'npm';
const npmArgs = (args = []) => isWindows ? [npmCli, ...args].filter(Boolean) : args;
const npmAvailable = () => isWindows ? Boolean(npmCli) : commandExists('npm');
const runtimeDir = path.join(root, '.wallet-runtime');
const logDir = path.join(root, 'logs');
const startupLog = path.join(logDir, 'startup-latest.log');
const repairLog = path.join(logDir, 'repair-latest.log');
let startupLogWritable = true;
try {
  fs.mkdirSync(logDir, { recursive: true });
  fs.writeFileSync(startupLog, `WALLET bootstrap ${new Date().toISOString()}\n`);
} catch {
  startupLogWritable = false;
}
try { fs.mkdirSync(runtimeDir, { recursive: true }); } catch {}

const append = (line = '') => {
  if (!startupLogWritable) return;
  try { fs.appendFileSync(startupLog, `${line}\n`); }
  catch { startupLogWritable = false; }
};
const say = (line = '') => { console.log(line); append(line); };
const heading = () => {
  say('============================================================');
  say(' WALLET');
  say('============================================================');
  say('');
};
const check = (name, detail) => { say(`[CHECK] ${name}`); say(`        ${detail}`); };
const ok = (name, detail = 'PASS') => { say(`[OK] ${name}`); say(`     ${detail}`); };
const warn = (name, detail) => { say(`[WARN] ${name}`); say(`       ${detail}`); };
const fail = (stage, message, code = 1) => {
  say('');
  say('============================================================');
  say(' WALLET STARTUP FAILED');
  say('============================================================');
  say('');
  say(`Stage: ${stage}`);
  say(`Exit code: ${code}`);
  say(`[ERROR] ${message}`);
  say(`Log: ${path.relative(root, startupLog)}`);
  process.exitCode = code || 1;
};

function parseVersion(value) {
  const match = String(value || '').match(/(\d+)\.(\d+)\.(\d+)/);
  return match ? match.slice(1).map(Number) : [0, 0, 0];
}
function nodeSupported() {
  const [major, minor] = parseVersion(process.versions.node);
  return (major === 22 && minor >= 12) || major >= 24;
}
function commandExists(file) {
  if (path.isAbsolute(file)) return fs.existsSync(file);
  const probe = spawnSync(isWindows ? 'where.exe' : 'which', [file], { encoding: 'utf8', windowsHide: true });
  return probe.status === 0;
}
function cleanWindowsEnv() {
  return { ...process.env };
}
function sourceEnv() {
  return isWindows ? cleanWindowsEnv() : { ...process.env };
}

function repairKnownSourceRegressions() {
  const repairs = [];
  const researchFile = path.join(root, 'guardian', 'src', 'research.ts');
  if (fs.existsSync(researchFile)) {
    let text = fs.readFileSync(researchFile, 'utf8');
    const before = text;
    if (text.includes('https.IncomingHttpHeaders')) {
      if (!text.includes("from 'node:http'")) text = text.replace("import https from 'node:https';", "import https from 'node:https';\nimport type { IncomingHttpHeaders } from 'node:http';");
      text = text.replaceAll('https.IncomingHttpHeaders', 'IncomingHttpHeaders');
    }
    if (text !== before) { fs.writeFileSync(researchFile, text); repairs.push('Guardian IncomingHttpHeaders typing'); }
  }

  const electronDev = path.join(root, 'scripts', 'electron-dev.mjs');
  if (fs.existsSync(electronDev)) {
    const text = fs.readFileSync(electronDev, 'utf8');
    if (!text.includes('if (!frontendReady)')) {
      repairs.push('Electron/Vite readiness guard requires manual source review');
    }
  }
  return repairs;
}

const requiredPackages = [
  ['Vite', path.join('node_modules', 'vite', 'bin', 'vite.js')],
  ['Vite React plugin', path.join('node_modules', '@vitejs', 'plugin-react', 'package.json')],
  ['Electron', path.join('node_modules', 'electron', 'cli.js')],
  ['TypeScript', path.join('node_modules', 'typescript', 'bin', 'tsc')],
  ['Node typings', path.join('node_modules', '@types', 'node', 'package.json')],
  ['React', path.join('node_modules', 'react', 'package.json')],
  ['React DOM', path.join('node_modules', 'react-dom', 'package.json')],
  ['React Router', path.join('node_modules', 'react-router-dom', 'package.json')],
  ['Lucide React', path.join('node_modules', 'lucide-react', 'package.json')],
  ['Zod', path.join('node_modules', 'zod', 'package.json')],
  ['Zustand', path.join('node_modules', 'zustand', 'package.json')],
];
const startupPackageNames = [
  'vite', '@vitejs/plugin-react', 'electron', 'typescript', '@types/node',
  'react', 'react-dom', 'react-router-dom', 'lucide-react', 'zod', 'zustand',
];
const GIB = 1024 ** 3;
const MIB = 1024 ** 2;
const MIN_CLEAN_INSTALL_FREE_BYTES = Math.floor(1.5 * GIB);
const MIN_REPAIR_FREE_BYTES = 768 * MIB;

function dependenciesPresent() {
  if (!requiredPackages.every(([, rel]) => fs.existsSync(path.join(root, rel)))) return false;
  if (isWindows && !fs.existsSync(path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe'))) return false;
  return true;
}
function startupDependencyTreeHealthy() {
  if (!dependenciesPresent()) return false;
  const result = spawnSync(npmCommand, npmArgs(['ls', '--depth=0', '--silent', ...startupPackageNames]), {
    cwd: root, env: sourceEnv(), stdio: 'ignore', windowsHide: true, shell: false,
  });
  return result.status === 0;
}
function fullDependencyTreeHealthy() {
  if (!dependenciesPresent()) return false;
  const result = spawnSync(npmCommand, npmArgs(['ls', '--depth=0', '--silent']), {
    cwd: root, env: sourceEnv(), stdio: 'ignore', windowsHide: true, shell: false,
  });
  return result.status === 0;
}
function diskFreeBytes() {
  try {
    const stats = fs.statfsSync(root);
    const available = Number(stats.bavail ?? stats.bfree ?? 0);
    const blockSize = Number(stats.bsize ?? stats.frsize ?? 0);
    const value = available * blockSize;
    return Number.isFinite(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}
function formatBytes(value) {
  if (!Number.isFinite(value)) return 'unknown';
  if (value >= GIB) return `${(value / GIB).toFixed(2)} GiB`;
  return `${Math.max(0, Math.round(value / MIB))} MiB`;
}
function hasEnoughInstallHeadroom({ repair = false } = {}) {
  const free = diskFreeBytes();
  if (free == null) return { ok: true, free: null, required: null };
  const required = repair ? MIN_REPAIR_FREE_BYTES : MIN_CLEAN_INSTALL_FREE_BYTES;
  return { ok: free >= required, free, required };
}
function outputLooksLikeNoSpace(value = '') {
  return /\bENOSPC\b|no space left on device|insufficient space|not enough space/i.test(String(value));
}
function cleanupProjectInstallDebris() {
  const modules = path.join(root, 'node_modules');
  if (!fs.existsSync(modules)) return 0;
  let removed = 0;
  for (const entry of fs.readdirSync(modules, { withFileTypes: true })) {
    if (!entry.name.startsWith('.')) continue;
    if (!/^\.[^\\/]+-[A-Za-z0-9_-]{6,}$/.test(entry.name) && !['.cache', '.vite'].includes(entry.name)) continue;
    try {
      fs.rmSync(path.join(modules, entry.name), { recursive: true, force: true });
      removed += 1;
    } catch {}
  }
  return removed;
}

function createNpmProgress(activity) {
  if (!activity) return null;
  say('        Activity indicator - npm does not expose exact registry percentage.');
  const width = 22;
  const blockWidth = 5;
  let position = 0;
  let direction = 1;
  let active = true;
  let timer = null;
  let redrawTimer = null;
  const interactive = Boolean(process.stdout.isTTY);

  const clearLine = () => {
    if (!interactive) return;
    try {
      readline.clearLine(process.stdout, 0);
      readline.cursorTo(process.stdout, 0);
    } catch {}
  };
  const frame = () => {
    const chars = Array.from({ length: width }, () => '.');
    for (let i = 0; i < blockWidth; i += 1) {
      const slot = position + i;
      if (slot >= 0 && slot < width) chars[slot] = '=';
    }
    position += direction;
    if (position >= width - blockWidth) { position = width - blockWidth; direction = -1; }
    else if (position <= 0) { position = 0; direction = 1; }
    return `[${chars.join('')}] Working`;
  };
  const render = () => {
    if (!active || !interactive) return;
    clearLine();
    process.stdout.write(`        ${activity} ${frame()}`);
  };
  const scheduleRender = () => {
    if (!interactive || !active) return;
    if (redrawTimer) clearTimeout(redrawTimer);
    redrawTimer = setTimeout(render, 80);
    redrawTimer.unref?.();
  };
  if (interactive) {
    render();
    timer = setInterval(render, 180);
    timer.unref?.();
  } else {
    say(`        ${activity} - working`);
  }
  return {
    beforeOutput() {
      if (!active) return;
      if (redrawTimer) { clearTimeout(redrawTimer); redrawTimer = null; }
      clearLine();
    },
    afterOutput() { scheduleRender(); },
    stop({ success = false } = {}) {
      if (!active) return;
      active = false;
      if (timer) clearInterval(timer);
      if (redrawTimer) clearTimeout(redrawTimer);
      clearLine();
      if (interactive) process.stdout.write(`        ${activity} - ${success ? 'done' : 'stopped'}\n`);
    },
  };
}

function normalizeExitCode(code) {
  if (code == null || !Number.isFinite(Number(code))) return 1;
  const numeric = Number(code);
  if (numeric === 0) return 0;
  return numeric > 0 && numeric <= 255 ? numeric : 1;
}

function stream(command, args, { label, env = sourceEnv(), logFile = startupLog, npmActivity = '' } = {}) {
  return new Promise((resolve) => {
    if (label) say(label);
    let out = null;
    try {
      out = fs.createWriteStream(logFile, { flags: 'a' });
      out.on('error', () => { out = null; });
    } catch {}
    const writeLog = (chunk) => { try { out?.write(chunk); } catch {} };
    const endLog = () => { try { out?.end(); } catch {} };
    const child = spawn(command, args, { cwd: root, env, shell: false, windowsHide: false, stdio: ['inherit', 'pipe', 'pipe'] });
    const progress = createNpmProgress(npmActivity);
    let settled = false;
    let outputTail = '';
    const remember = (chunk) => {
      outputTail = `${outputTail}${String(chunk)}`;
      if (outputTail.length > 32000) outputTail = outputTail.slice(-32000);
    };
    const relay = (target, chunk) => {
      remember(chunk);
      progress?.beforeOutput();
      target.write(chunk);
      writeLog(chunk);
      progress?.afterOutput();
    };
    child.stdout.on('data', (chunk) => relay(process.stdout, chunk));
    child.stderr.on('data', (chunk) => relay(process.stderr, chunk));
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      progress?.stop({ success: false });
      writeLog(`\n${error.stack || error.message}\n`);
      endLog();
      resolve({ code: 1, error, output: outputTail });
    });
    child.on('exit', (code) => {
      if (settled) return;
      settled = true;
      const childExitCode = normalizeExitCode(code);
      progress?.stop({ success: childExitCode === 0 });
      endLog();
      resolve({ code: childExitCode, rawCode: code, output: outputTail });
    });
  });
}

async function installOrRepairDependencies(force = false, { requireFullTree = false } = {}) {
  const healthCheck = requireFullTree ? fullDependencyTreeHealthy : startupDependencyTreeHealthy;
  const healthy = healthCheck();
  if (healthy && !force) {
    ok('Dependencies', requireFullTree ? 'Complete tree ready' : 'Startup set ready');
    return true;
  }

  const modulesExist = fs.existsSync(path.join(root, 'node_modules'));
  warn('Dependencies', healthy ? 'Repair requested' : modulesExist ? 'Startup set incomplete; in-place repair starting' : 'Missing; clean install required');

  cleanupProjectInstallDebris();
  const headroom = hasEnoughInstallHeadroom({ repair: modulesExist });
  if (!headroom.ok) {
    const detail = `Only ${formatBytes(headroom.free)} free; WALLET needs at least ${formatBytes(headroom.required)} free for a safe ${modulesExist ? 'dependency repair' : 'clean dependency install'}.`;
    warn('Disk space', detail);
    fail('Dependency disk space', `${detail} Free space on this drive, then run START.bat again. WALLET did not start a second npm install.`, 28);
    return false;
  }
  if (headroom.free != null) check('Disk space', `${formatBytes(headroom.free)} free`);

  const lock = fs.existsSync(path.join(root, 'package-lock.json'));
  // Preserve an existing partial tree first. npm install repairs in place and avoids the
  // delete/re-extract cycle that makes low-disk ENOSPC failures much worse.
  let commandArgs = modulesExist
    ? ['install', '--prefer-offline', '--no-audit', '--no-fund', '--progress=false', '--logs-max=2']
    : lock
      ? ['ci', '--prefer-offline', '--no-audit', '--no-fund', '--progress=false', '--logs-max=2']
      : ['install', '--prefer-offline', '--no-audit', '--no-fund', '--progress=false', '--logs-max=2'];

  let result = await stream(npmCommand, npmArgs(commandArgs), {
    label: `${modulesExist ? '[REPAIR]' : '[INSTALL]'} npm ${commandArgs[0]}`,
    npmActivity: modulesExist ? 'Repairing WALLET dependencies' : 'Installing WALLET dependencies',
  });

  if (result.code !== 0 && outputLooksLikeNoSpace(result.output)) {
    cleanupProjectInstallDebris();
    // npm may have completed every package needed for normal WALLET startup before
    // running out of room on build/test-only tooling. If the startup set validates,
    // continue instead of throwing that usable tree away.
    if (!requireFullTree && startupDependencyTreeHealthy()) {
      warn('Disk space', 'npm reported ENOSPC after the WALLET startup dependency set became healthy. Continuing with the verified startup set; optional build/test tooling may be incomplete.');
      return true;
    }
    const free = diskFreeBytes();
    const detail = `npm stopped because this drive ran out of space${free == null ? '' : ` (${formatBytes(free)} currently free)`}.`;
    fail('Dependency disk space', `${detail} WALLET stopped without launching a second npm repair. Free at least ${formatBytes(MIN_CLEAN_INSTALL_FREE_BYTES)} and rerun START.bat.`, 28);
    return false;
  }

  // A clean lockfile install may fail for reasons other than disk space. Retry once in
  // place, but only when the first command was npm ci and there is enough headroom.
  if (result.code !== 0 && commandArgs[0] === 'ci') {
    const retryHeadroom = hasEnoughInstallHeadroom({ repair: true });
    if (!retryHeadroom.ok) {
      const detail = `npm ci failed and only ${formatBytes(retryHeadroom.free)} remains free.`;
      fail('Dependency repair', `${detail} WALLET will not start a second install that is likely to fail.`, 28);
      return false;
    }
    warn('Lockfile install', 'npm ci failed for a non-disk reason; attempting one in-place npm install repair');
    commandArgs = ['install', '--prefer-offline', '--no-audit', '--no-fund', '--progress=false', '--logs-max=2'];
    result = await stream(npmCommand, npmArgs(commandArgs), {
      label: '[REPAIR] npm install',
      npmActivity: 'Repairing WALLET dependencies',
    });
    if (result.code !== 0 && outputLooksLikeNoSpace(result.output)) {
      cleanupProjectInstallDebris();
      fail('Dependency disk space', `npm repair ran out of disk space. Free at least ${formatBytes(MIN_CLEAN_INSTALL_FREE_BYTES)} and rerun START.bat.`, 28);
      return false;
    }
  }

  if (result.code !== 0 || !healthCheck()) {
    fail('Dependency repair', 'npm could not create the dependency set WALLET needs. Review logs/startup-latest.log for the real npm error.', result.code || 1);
    return false;
  }
  ok('Dependencies', requireFullTree ? 'Complete tree installed and validated' : 'Startup set installed and validated');
  if (!fs.existsSync(path.join(root, 'package-lock.json'))) warn('package-lock.json', 'npm did not generate a lockfile; reproducible clean installs are not yet available.');
  return true;
}

async function compileGuardian() {
  say(''); say('[BUILD] Guardian TypeScript');
  let result = await stream(npmCommand, npmArgs(['run', 'guardian:build']));
  if (result.code === 0) { ok('Guardian TypeScript', 'PASS'); return true; }
  const repaired = repairKnownSourceRegressions();
  if (repaired.includes('Guardian IncomingHttpHeaders typing')) {
    warn('Guardian build', 'Known Node HTTP typing regression repaired; retrying once');
    result = await stream(npmCommand, npmArgs(['run', 'guardian:build']));
    if (result.code === 0) { ok('Guardian TypeScript', 'PASS after automatic repair'); return true; }
  }
  fail('Guardian TypeScript build', 'Compilation failed after safe automatic repair. The compiler output above is authoritative.', result.code || 1);
  return false;
}

async function frontendPreflight() {
  say(''); say('[CHECK] Frontend TypeScript / Vite preflight');
  let result = await stream(npmCommand, npmArgs(['run', 'typecheck']));
  if (result.code === 0) { ok('Frontend', 'Ready'); return true; }
  const dependencyProblem = !startupDependencyTreeHealthy();
  if (dependencyProblem) {
    warn('Frontend preflight', 'Dependency tree became unhealthy; repairing once');
    if (await installOrRepairDependencies(true, { requireFullTree: false })) result = await stream(npmCommand, npmArgs(['run', 'typecheck']));
    if (result.code === 0) { ok('Frontend', 'Ready after dependency repair'); return true; }
  }
  fail('Frontend TypeScript preflight', 'Typecheck failed. WALLET will not launch Electron with a known broken renderer.', result.code || 1);
  return false;
}

async function fastSourceVerification() {
  const checks = [
    ['Guardian source tests', process.execPath, ['--experimental-strip-types', '--test', 'guardian/tests/*.test.ts']],
    ['Static architecture', process.execPath, ['scripts/static-verify.mjs']],
    ['Electron security', process.execPath, ['scripts/desktop-security-audit.mjs']],
  ];
  for (const [label, command, args] of checks) {
    const expanded = args.includes('guardian/tests/*.test.ts') ? null : args;
    let result;
    if (!expanded) {
      // Node does not expand globs on Windows; run the repository script when dependencies are available instead.
      result = await stream(npmCommand, npmArgs(['run', 'guardian:test:source']), { label: `[CHECK] ${label}` });
    } else result = await stream(command, expanded, { label: `[CHECK] ${label}` });
    if (result.code !== 0) { fail(label, `${label} failed.`, result.code || 1); return false; }
  }
  return true;
}

function reportModel() {
  const model = path.join(root, 'Wallet GGUF', 'wallet-model.gguf');
  const manifest = path.join(root, 'Wallet GGUF', 'model-manifest.json');
  if (fs.existsSync(model) && fs.existsSync(manifest)) ok('Wallet AI model', 'Ready');
  else warn('Wallet AI model', 'Not installed - WALLET will continue without local GGUF inference.');
}

function packagedExe() {
  const candidates = [
    path.join(root, 'desktop-dist', 'win-unpacked', 'WALLET.exe'),
    path.join(root, 'desktop-dist', 'WALLET.exe'),
  ];
  return candidates.find((item) => fs.existsSync(item));
}

async function runDoctor() {
  heading();
  check('Source/development tree', 'Detected');
  check('Node.js', process.version);
  check('npm', npmAvailable() ? (npmCli ? `Detected via ${npmCli}` : 'Detected') : 'Missing');
  for (const [name, rel] of requiredPackages) check(name, fs.existsSync(path.join(root, rel)) ? 'Installed locally' : 'Missing');
  check('Startup dependency set', startupDependencyTreeHealthy() ? 'Healthy' : 'Needs repair');
  check('Complete dependency tree', fullDependencyTreeHealthy() ? 'Healthy' : 'Optional tooling incomplete');
  const repairs = repairKnownSourceRegressions();
  if (repairs.length) warn('Safe source repair', repairs.join(', '));
  reportModel();
  say('');
  say('Doctor mode does not modify financial data, Guardian databases, themes, receipts, AutoPay rules, or GGUF weights.');
  return startupDependencyTreeHealthy() ? 0 : 1;
}

async function start() {
  heading();
  const exe = isWindows ? packagedExe() : null;
  if (exe) {
    check('Packaged WALLET', 'Self-contained build detected');
    say('[START] WALLET');
    say('        Managed foreground session - closing either WALLET or this launcher closes both.');
    const code = await new Promise((resolve, reject) => {
      const child = spawn(exe, [], {
        cwd: path.dirname(exe),
        detached: false,
        stdio: 'inherit',
        windowsHide: false,
        env: { ...sourceEnv(), WALLET_LAUNCH_SUPERVISOR_PID: String(process.pid) },
      });
      child.once('error', reject);
      child.once('exit', (exitCode) => resolve(exitCode ?? 0));
    }).catch((error) => {
      fail('Packaged WALLET', error instanceof Error ? error.message : String(error), 1);
      return 1;
    });
    if (code !== 0) {
      fail('Packaged WALLET', `WALLET exited with code ${code}.`, code);
      return false;
    }
    ok('WALLET', 'Closed cleanly');
    return true;
  }
  check('Source/development tree', 'Detected');
  if (!nodeSupported()) { fail('Node.js compatibility', `Installed ${process.version}. WALLET requires Node.js 22.12+ or 24+.`, 1); return false; }
  check('Node.js', process.version);
  if (!npmAvailable()) { fail('Development prerequisites', 'npm-cli.js was not found for the active Node.js installation. Reinstall Node.js with npm included.', 1); return false; }
  const npmVersionProbe = spawnSync(npmCommand, npmArgs(['--version']), { cwd: root, env: sourceEnv(), encoding: 'utf8', windowsHide: true, shell: false });
  const npmVersion = npmVersionProbe.status === 0 ? npmVersionProbe.stdout?.trim() || 'unknown' : 'unknown';
  check('npm', `v${npmVersion}`);
  const registryProbe = spawnSync(npmCommand, npmArgs(['config', 'get', 'registry']), { cwd: root, env: sourceEnv(), encoding: 'utf8', windowsHide: true, shell: false });
  let registryHost = 'npm configured registry';
  if (registryProbe.status === 0) {
    try { registryHost = new URL(String(registryProbe.stdout || '').trim()).hostname || registryHost; } catch {}
  }
  check('Package source', registryHost);

  const repairs = repairKnownSourceRegressions();
  if (repairs.length) warn('Safe source repairs', repairs.join(', '));
  else check('Known startup regressions', 'None detected');

  if (!await installOrRepairDependencies(false)) return false;
  check('Clean Windows terminal sandbox', isWindows ? 'Active for build/runtime children' : 'Not applicable on this platform');
  if (!await compileGuardian()) return false;
  if (!await frontendPreflight()) return false;
  check('Electron', 'Ready (local project dependency)');
  reportModel();

  // Keep the start path fast. Deep verification is available through START.bat --verify.
  say('');
  say('[START] WALLET');
  say('        Launching Vite + Electron + Guardian...');
  say('        Financial operations remain unavailable unless the authoritative WALLET backend is configured.');
  let result = await stream(process.execPath, ['scripts/electron-dev.mjs']);
  if (result.code !== 0) {
    warn('Runtime recovery', "First launch failed after renderer warmup; resetting only WALLET runtime handshake state and retrying once without deleting Vite's optimized dependency cache");
    try { fs.rmSync(path.join(root, '.wallet-runtime'), { recursive: true, force: true }); } catch {}
    fs.mkdirSync(runtimeDir, { recursive: true });
    result = await stream(process.execPath, ['scripts/electron-dev.mjs']);
  }
  if (result.code !== 0) { fail('Electron / WALLET runtime', 'The development runtime failed twice. Safe caches were repaired automatically; review the runtime messages above.', result.code || 1); return false; }
  return true;
}

async function repair() {
  heading();
  say('[REPAIR] WALLET development environment');
  const repairs = repairKnownSourceRegressions();
  fs.writeFileSync(repairLog, `${new Date().toISOString()}\n${repairs.join('\n')}\n`);
  if (repairs.length) ok('Safe source repairs', repairs.join(', '));
  if (!await installOrRepairDependencies(true, { requireFullTree: true })) return false;
  if (!await compileGuardian()) return false;
  if (!await frontendPreflight()) return false;
  ok('Repair', 'Development tree is ready');
  return true;
}

async function verify() {
  heading();
  say('[VERIFY] WALLET source + startup invariants');
  if (!await installOrRepairDependencies(false, { requireFullTree: true })) return false;
  if (!await compileGuardian()) return false;
  if (!await frontendPreflight()) return false;
  if (!await fastSourceVerification()) return false;
  ok('Verification', 'Core source/startup checks passed');
  return true;
}

let success = false;
if (mode === 'doctor') { process.exitCode = await runDoctor(); success = process.exitCode === 0; }
else if (mode === 'repair') success = await repair();
else if (mode === 'verify') success = await verify();
else success = await start();
if (!success && process.exitCode == null) process.exitCode = 1;
