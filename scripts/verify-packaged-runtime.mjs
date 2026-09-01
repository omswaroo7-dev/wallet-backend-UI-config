import fs from 'node:fs';
import path from 'node:path';

const unpacked = path.resolve('desktop-dist', 'win-unpacked');
const resources = path.join(unpacked, 'resources');
const expected = [
  path.join(unpacked, 'WALLET.exe'),
  path.join(resources, 'app.asar'),
  path.join(resources, 'guardian', 'src', 'main.js'),
  path.join(resources, 'native', 'win32-x64', 'llama', 'llama-server.exe'),
  path.join(resources, 'seed-model', 'model-manifest.json'),
  path.join(resources, 'runtime-meta', 'runtime-manifest.json'),
];
for (const file of expected) if (!fs.existsSync(file)) throw new Error(`Packaged runtime resource missing: ${file}`);
const forbidden = ['node.exe', 'npm.cmd', 'python.exe', 'cargo.exe', 'rustc.exe', 'cmake.exe', 'java.exe'];
const found = [];
const walk = (dir) => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const full = path.join(dir, entry.name); if (entry.isDirectory()) walk(full); else if (forbidden.includes(entry.name.toLowerCase())) found.push(full); } };
walk(unpacked);
if (found.length) throw new Error(`Unexpected developer runtime artifacts: ${found.join(', ')}`);
const textFiles = [];
walk(resources);
function scan(dir) { for (const entry of fs.readdirSync(dir,{withFileTypes:true})) { const full=path.join(dir,entry.name); if(entry.isDirectory())scan(full); else if(/\.(?:json|js|mjs|txt)$/i.test(entry.name) && fs.statSync(full).size < 5_000_000) textFiles.push(full); } }
textFiles.length=0; scan(resources);
const bad = /(C:\\Program Files\\nodejs|PYTHONHOME|CARGO_HOME|RUSTUP_HOME|JAVA_HOME|\\python\.exe|\\cargo\.exe|\\rustc\.exe|\\cmake\.exe)/i;
for (const file of textFiles) if (bad.test(fs.readFileSync(file,'utf8'))) throw new Error(`Packaged runtime contains a developer-path assumption: ${file}`);
console.log('PASS  Packaged Windows runtime resources and zero-system-dependency invariants verified.');
