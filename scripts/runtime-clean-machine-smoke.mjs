import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

if (process.platform !== 'win32') {
  console.log('SKIP  Clean-machine launch smoke requires a Windows x64 build host.');
  process.exit(0);
}
const exe = path.resolve('desktop-dist', 'win-unpacked', 'WALLET.exe');
if (!fs.existsSync(exe)) throw new Error(`Packaged WALLET executable not found: ${exe}`);
const smokeFile = path.join(os.tmpdir(), `wallet-runtime-smoke-${process.pid}.json`);
fs.rmSync(smokeFile, { force: true });
const systemRoot = process.env.SystemRoot || 'C:\\Windows';
const env = {
  SystemRoot: systemRoot,
  WINDIR: systemRoot,
  USERPROFILE: process.env.USERPROFILE || os.homedir(),
  LOCALAPPDATA: process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
  APPDATA: process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
  TEMP: process.env.TEMP || os.tmpdir(),
  TMP: process.env.TMP || os.tmpdir(),
  PATH: path.join(systemRoot, 'System32'),
  WALLET_RUNTIME_SMOKE_FILE: smokeFile,
};
const child = spawn(exe, [], { env, stdio: 'ignore', windowsHide: true, detached: false });
let result = null;
for (let i = 0; i < 240; i += 1) {
  if (fs.existsSync(smokeFile)) { result = JSON.parse(fs.readFileSync(smokeFile, 'utf8')); break; }
  if (child.exitCode !== null) break;
  await new Promise((resolve) => setTimeout(resolve, 125));
}
if (child.exitCode === null) child.kill();
fs.rmSync(smokeFile, { force: true });
if (!result?.walletReady || result.guardian?.authority !== 'intelligence_only' || result.guardian?.bind !== '127.0.0.1') throw new Error('Packaged WALLET did not pass stripped-PATH readiness smoke.');
console.log('PASS  Packaged WALLET starts with stripped PATH and bundled Guardian.');
