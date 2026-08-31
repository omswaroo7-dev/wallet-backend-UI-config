import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const spec = JSON.parse(fs.readFileSync(path.join(root, 'runtime', 'native-runtime-source.json'), 'utf8'));
const cacheDir = path.join(root, '.build-cache', 'native');
const archivePath = path.join(cacheDir, spec.archive);
const targetDir = path.join(root, 'runtime', 'native', 'win32-x64', 'llama');

function hashFile(filename) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filename));
  return hash.digest('hex');
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', windowsHide: true });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`${command} exited with ${code}.`)));
  });
}

async function download() {
  if (fs.existsSync(archivePath) && hashFile(archivePath) === spec.sha256) return;
  fs.mkdirSync(cacheDir, { recursive: true });
  const temp = `${archivePath}.download`;
  fs.rmSync(temp, { force: true });
  console.log(`Downloading pinned ${spec.provider} runtime ${spec.release}...`);
  const response = await fetch(spec.url, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
  if (!response.ok || !response.body) throw new Error(`Native runtime download failed (${response.status}).`);
  const file = fs.createWriteStream(temp, { flags: 'wx' });
  for await (const chunk of response.body) file.write(chunk);
  await new Promise((resolve, reject) => { file.end(resolve); file.on('error', reject); });
  const actual = hashFile(temp);
  if (actual !== spec.sha256) { fs.rmSync(temp, { force: true }); throw new Error(`Native runtime SHA-256 mismatch: ${actual}`); }
  fs.renameSync(temp, archivePath);
}

async function extract() {
  const stage = path.join(cacheDir, `extract-${process.pid}-${Date.now()}`);
  fs.mkdirSync(stage, { recursive: true });
  try {
    if (process.platform === 'win32') {
      const escapedArchive = archivePath.replaceAll("'", "''");
      const escapedStage = stage.replaceAll("'", "''");
      await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `Expand-Archive -LiteralPath '${escapedArchive}' -DestinationPath '${escapedStage}' -Force`]);
    } else {
      await run('unzip', ['-q', archivePath, '-d', stage]);
    }
    const files = [];
    const walk = (dir) => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const full = path.join(dir, entry.name); entry.isDirectory() ? walk(full) : files.push(full); } };
    walk(stage);
    const server = files.find((file) => path.basename(file).toLowerCase() === spec.requiredExecutable.toLowerCase());
    if (!server) throw new Error(`${spec.requiredExecutable} is missing from the verified upstream archive.`);
    const sourceDir = path.dirname(server);
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.mkdirSync(targetDir, { recursive: true });
    for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      fs.copyFileSync(path.join(sourceDir, entry.name), path.join(targetDir, entry.name));
    }
    fs.writeFileSync(path.join(targetDir, 'runtime-origin.json'), `${JSON.stringify({ provider: spec.provider, release: spec.release, archive: spec.archive, archiveSha256: spec.sha256 }, null, 2)}\n`);
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

await download();
await extract();
const helper = path.join(targetDir, spec.requiredExecutable);
if (!fs.existsSync(helper)) throw new Error('Native GGUF runtime preparation failed.');
console.log(`Prepared ${path.relative(root, helper)} from verified ${spec.release}.`);
