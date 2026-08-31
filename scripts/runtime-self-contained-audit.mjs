import fs from 'node:fs';
import path from 'node:path';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const main = fs.readFileSync('electron/main.mjs', 'utf8');
const preload = fs.readFileSync('electron/preload.cjs', 'utf8');
const guardianMain = fs.readFileSync('guardian/src/main.ts', 'utf8');
const runtime = JSON.parse(fs.readFileSync('runtime/runtime-manifest.json', 'utf8'));
const deps = JSON.parse(fs.readFileSync('runtime/runtime-dependencies.json', 'utf8'));
const nativeSpec = JSON.parse(fs.readFileSync('runtime/native-runtime-source.json', 'utf8'));
const ggufProcess = fs.readFileSync('runtime/gguf-process.mjs', 'utf8');
const packagedMode = process.argv.includes('--packaged');
const helperDir = path.join('runtime', 'native', 'win32-x64', 'llama');
const helper = path.join(helperDir, 'llama-server.exe');

const productionText = [main, preload, ggufProcess, guardianMain].join('\n');
const badRuntimeExec = /spawn\s*\(\s*['"](?:node|node\.exe|npm|npm\.cmd|npx|python|python3|pip|cargo|rustc|cmake|ninja|gcc|clang|java|javac|powershell|cmd|bash|wsl|git|llama-(?:cli|server))['"]/i;
const preloadRequires = preload.match(/\brequire\s*\([^)]*\)/g) || [];
const checks = [
  ['Electron runtime is bundled by desktop packaging', runtime.electronBundled === true && runtime.nodeBundled === true],
  ['No customer SDK/runtime dependency declared', deps.systemNodeRequired === false && deps.systemNpmRequired === false && deps.systemPythonRequired === false && deps.systemRustRequired === false && deps.systemJavaRequired === false && deps.systemCompilerRequired === false],
  ['Guardian packaged entry is compiled JavaScript', /guardian[',\s]+['"]src['"],[\s\S]*['"]main\.js['"]/.test(main) && !/guardian[\\/].*main\.ts/.test(main)],
  ['Guardian uses Electron bundled Node runtime', /spawn\(process\.execPath, \[entry\]/.test(main) && /ELECTRON_RUN_AS_NODE:\s*['"]1['"]/.test(main)],
  ['Guardian SQLite path is WALLET userData', /WALLET_GUARDIAN_DB_FILE:\s*databaseFile/.test(main) && /app\.getPath\(['"]userData['"]\)/.test(main)],
  ['Guardian local service stays loopback-only', /127\.0\.0\.1/.test(main) && /server\.listen\(port, ['"]127\.0\.0\.1['"]\)/.test(fs.readFileSync('guardian/src/server.ts','utf8'))],
  ['GGUF helper is an absolute bundled resource path', /process\.resourcesPath[\s\S]*native[\s\S]*llama-server\.exe/.test(main)],
  ['GGUF helper never comes from user input or PATH', /spawn\(this\.helperPath, args/.test(ggufProcess) && !badRuntimeExec.test(productionText)],
  ['GGUF runtime binds loopback and uses dynamic local port', /--host', '127\.0\.0\.1'/.test(ggufProcess) && /freePort\(/.test(ggufProcess)],
  ['GGUF runtime forbids build/download on customer machine by using a prebuilt executable', runtime.ggufRuntime?.systemRuntimeRequired === false && nativeSpec.requiredExecutable === 'llama-server.exe'],
  ['Model remains external and replaceable under userData', /app\.getPath\(['"]userData['"]\), ['"]Wallet GGUF['"]/.test(main)],
  ['Renderer remains sandboxed', /contextIsolation:\s*true/.test(main) && /nodeIntegration:\s*false/.test(main) && /sandbox:\s*true/.test(main)],
  ['Preload is sandbox-compatible and exposes no filesystem/shell/process execution', /require\(['"]electron['"]\)/.test(preload) && preloadRequires.every((call) => /require\(['"]electron['"]\)/.test(call)) && !/(node:fs|child_process|shell\.|exec\(|spawn\()/.test(preload)],
  ['IPC checks renderer origin', /assertTrustedIpc\(event\)/.test(main)],
  ['Normal-user Windows install', pkg.build?.win?.requestedExecutionLevel === 'asInvoker' && pkg.build?.nsis?.perMachine === false],
  ['Native runtime is shipped with extraResources', JSON.stringify(pkg.build?.extraResources || []).includes('runtime/native/win32-x64/llama')],
  ['No production dependence on developer environment variables', !/(NODE_PATH|PYTHONHOME|CARGO_HOME|RUSTUP_HOME|JAVA_HOME)/.test(productionText)],
  ['No arbitrary command execution primitive in renderer bridge', !/execute-anything|executeAnything|runCommand|shellExec/i.test(preload)],
];

if (packagedMode) {
  checks.push(['Bundled GGUF helper exists', fs.existsSync(helper)]);
  const dlls = fs.existsSync(helperDir) ? fs.readdirSync(helperDir).filter((name) => name.toLowerCase().endsWith('.dll')) : [];
  checks.push(['Bundled GGUF helper ships adjacent runtime DLLs', dlls.length > 0]);
  if (fs.existsSync(helper)) {
    const raw = fs.readFileSync(helper).toString('latin1');
    const imports = [...new Set((raw.match(/[A-Za-z0-9_.-]+\.dll/gi) || []).map((x) => x.toLowerCase()))];
    const vc = imports.filter((name) => /^vcruntime\d+.*\.dll$|^msvcp\d+.*\.dll$/.test(name));
    const missing = vc.filter((name) => !fs.existsSync(path.join(helperDir, name)));
    checks.push(['MSVC runtime imports are app-local when required', missing.length === 0]);
    if (missing.length) console.error(`Missing app-local VC runtime DLLs: ${missing.join(', ')}`);
  }
}

let failed = 0;
for (const [name, pass] of checks) { console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`); if (!pass) failed += 1; }
console.log(`\n${checks.length - failed}/${checks.length} self-contained runtime checks passed.`);
if (failed) process.exit(1);
