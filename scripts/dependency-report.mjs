import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const lock = fs.existsSync('package-lock.json') ? JSON.parse(fs.readFileSync('package-lock.json', 'utf8')) : null;
const targets = ['inflight', 'rimraf', 'glob', 'boolean'];
const direct = new Set([...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {})]);
const isWindows = process.platform === 'win32';

function resolveNpmInvocation() {
  if (!isWindows) return { command: 'npm', prefix: [] };
  const candidates = [process.env.npm_execpath, path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')].filter(Boolean);
  const cli = candidates.find((candidate) => fs.existsSync(candidate));
  return cli ? { command: process.execPath, prefix: [cli] } : null;
}

function lockHits(name) {
  if (!lock?.packages) return [];
  return Object.entries(lock.packages)
    .filter(([key]) => key === `node_modules/${name}` || key.endsWith(`/node_modules/${name}`))
    .map(([key, value]) => ({ path: key, version: value?.version || 'unknown' }));
}

function lockParents(name) {
  if (!lock?.packages) return [];
  return Object.entries(lock.packages)
    .filter(([, value]) => value?.dependencies && Object.prototype.hasOwnProperty.call(value.dependencies, name))
    .map(([key, value]) => `${key || '<root>'} (${value?.version || 'root'}) -> ${name} ${value.dependencies[name]}`);
}

console.log('WALLET deprecated dependency ownership report');
console.log('------------------------------------------------------------');
const invocation = resolveNpmInvocation();
for (const name of targets) {
  let npmText = '';
  let npmUsable = false;
  if (invocation) {
    const result = spawnSync(invocation.command, [...invocation.prefix, 'ls', name, '--all'], { encoding: 'utf8', shell: false });
    npmText = `${result.stdout || ''}${result.stderr || ''}`.trim();
    npmUsable = !/ENOENT|missing node_modules|ELSPROBLEMS/i.test(npmText) && Boolean(npmText) && !/\(empty\)/i.test(npmText);
  }
  const hits = lockHits(name);
  const present = npmUsable || hits.length > 0;
  const classification = direct.has(name) ? 'DIRECT' : present ? 'TRANSITIVE' : 'NOT PRESENT';
  console.log(`\n${name}: ${classification}`);
  if (npmUsable) console.log(npmText);
  else if (hits.length) {
    console.log(`  lockfile: ${hits.map((hit) => `${hit.version} at ${hit.path}`).join(', ')}`);
    for (const parent of lockParents(name)) console.log(`  parent: ${parent}`);
    console.log('  npm ls unavailable because local node_modules is incomplete; lockfile ownership shown instead.');
  }
}
