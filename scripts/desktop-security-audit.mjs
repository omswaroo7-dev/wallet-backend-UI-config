import fs from 'node:fs';
const main = fs.readFileSync('electron/main.mjs','utf8');
const preload = fs.readFileSync('electron/preload.cjs','utf8');
const camera = fs.readFileSync('src/components/CameraCaptureModal.jsx','utf8');
const profile = fs.readFileSync('src/components/ProfileModal.jsx','utf8');
const archive = fs.readFileSync('src/archive/monthlyArchive.ts','utf8');
const pkg = JSON.parse(fs.readFileSync('package.json','utf8'));
const preloadRequires = preload.match(/\brequire\s*\([^)]*\)/g) || [];
const checks = [
  ['contextIsolation enabled', /contextIsolation:\s*true/.test(main)],
  ['renderer Node integration disabled', /nodeIntegration:\s*false/.test(main)],
  ['renderer sandbox enabled', /sandbox:\s*true/.test(main)],
  ['new windows denied', /setWindowOpenHandler\(\(\)\s*=>\s*\(\{ action: 'deny' \}\)\)/.test(main)],
  ['sandbox preload uses only Electron require and exposes no fs/child-process/shell capability', /require\(['"]electron['"]\)/.test(preload) && preloadRequires.every((call) => /require\(['"]electron['"]\)/.test(call)) && !/(child_process|\bfs\.|shell\.)/.test(preload)],
  ['renderer readiness handshake is origin-checked', /wallet:renderer-ready/.test(main) && /assertTrustedIpc\(event\)/.test(main)],
  ['IPC rejects unknown Guardian operation', /Guardian operation is not allowed/.test(main)],
  ['IPC rejects unknown GGUF operation', /GGUF operation is not allowed/.test(main)],
  ['archive writes HTML only through trusted save dialog', /showSaveDialog/.test(main) && /Archive destination must be an HTML file/.test(main)],
  ['archive size is bounded', /12_000_000/.test(main)],
  ['camera permission limited to trusted renderer', /setPermissionRequestHandler/.test(main) && /isTrustedRendererUrl/.test(main)],
  ['camera requests video only', /audio:\s*false/.test(camera)],
  ['camera stream stops tracks', /getTracks\(\)/.test(camera) && /track\.stop\(\)/.test(camera)],
  ['file upload fallback exists', /type="file"/.test(profile) && /Choose from files/.test(profile)],
  ['profile camera never references Guardian or Wallet AI', !/(guardian|walletai|wallet ai)/i.test(camera)],
  ['monthly archive excludes transport secret fields', !/(accessToken|guardianRuntime\.token|authorizationToken)/.test(archive)],
  ['Windows requested execution level is normal user', pkg.build?.win?.requestedExecutionLevel === 'asInvoker' && pkg.build?.nsis?.perMachine === false],
  ['packaged Guardian uses Electron runtime rather than external node', /ELECTRON_RUN_AS_NODE/.test(main) && /process\.execPath/.test(main)],
];
let failed=0; for(const [name,pass] of checks){console.log(`${pass?'PASS':'FAIL'}  ${name}`); if(!pass)failed++;}
console.log(`\n${checks.length-failed}/${checks.length} Electron/security checks passed.`); if(failed)process.exit(1);
