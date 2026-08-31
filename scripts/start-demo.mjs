import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const viteEntry = path.join(root, 'node_modules/vite/bin/vite.js');
if (!fs.existsSync(viteEntry)) {
  console.error('Vite is not installed. Run npm install before npm run dev:demo.');
  process.exit(1);
}

const child = spawn(process.execPath, [viteEntry, '--host', '127.0.0.1', '--port', '5173'], {
  cwd: root,
  stdio: 'inherit',
  shell: false,
  env: { ...process.env, VITE_WALLET_DEMO_MODE: 'true' },
});
child.on('exit', (code) => { process.exitCode = code ?? 0; });
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal));
