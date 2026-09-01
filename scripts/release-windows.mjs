import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const portableOnly = process.argv.includes('--portable');
function run(command, args, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', windowsHide: true, env: { ...process.env, ...extraEnv } });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`${command} ${args.join(' ')} failed with ${code}.`)));
  });
}
const node = process.execPath;
const npmCli = process.platform === 'win32' ? path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js') : null;
const npmCommand = process.platform === 'win32' && fs.existsSync(npmCli) ? [node, [npmCli]] : [process.platform === 'win32' ? 'npm.cmd' : 'npm', []];
const npmRun = (script) => run(npmCommand[0], [...npmCommand[1], 'run', script]);

await run(node, ['scripts/prepare-native-runtime.mjs']);
await run(node, ['scripts/runtime-self-contained-audit.mjs', '--packaged']);
await npmRun('test:all');
const builder = path.join(root, 'node_modules', 'electron-builder', 'out', 'cli', 'cli.js');
if (!fs.existsSync(builder)) throw new Error('electron-builder is missing. Run npm install on the build machine.');
await run(node, portableOnly ? [builder, '--win', 'portable', '--x64'] : [builder, '--win', '--x64']);
await run(node, ['scripts/verify-packaged-runtime.mjs']);
await run(node, ['scripts/runtime-clean-machine-smoke.mjs']);
console.log(portableOnly ? 'WALLET Windows x64 portable single-EXE release completed.' : 'WALLET Windows x64 self-contained installer release completed.');
