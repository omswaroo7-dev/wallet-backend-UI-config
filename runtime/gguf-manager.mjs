import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const WALLET_AI_RUNTIME_VERSION = '1.0.0';
export const MODEL_DIRECTORY_NAME = 'Wallet GGUF';
export const ACTIVE_MODEL_NAME = 'wallet-model.gguf';
export const MANIFEST_NAME = 'model-manifest.json';

const STATUS_MESSAGES = Object.freeze({
  ready: 'Wallet AI Model ready',
  not_installed: 'Wallet AI Model not installed',
  loading: 'Wallet AI Model loading',
  incompatible: 'Wallet AI Model incompatible',
  corrupt: 'Wallet AI Model could not be loaded',
});

function result(status, detail = '', extra = {}) {
  return { status, message: STATUS_MESSAGES[status] || 'Wallet AI Model unavailable', detail, ...extra };
}

function safeManifestModelFile(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 160 && path.basename(value) === value && value.toLowerCase().endsWith('.gguf');
}

function isHexSha256(value) { return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value); }

function compareVersion(actual, minimum) {
  const parse = (input) => String(input || '').split('.').map((part) => Number(part));
  const a = parse(actual); const b = parse(minimum);
  for (let i = 0; i < Math.max(a.length, b.length, 3); i += 1) {
    const av = Number.isFinite(a[i]) ? a[i] : 0; const bv = Number.isFinite(b[i]) ? b[i] : 0;
    if (av > bv) return 1; if (av < bv) return -1;
  }
  return 0;
}

export function validateManifestShape(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, error: 'manifest_invalid' };
  const manifest = value;
  if (!safeManifestModelFile(manifest.modelFile)) return { ok: false, error: 'model_file_invalid' };
  if (manifest.format !== 'GGUF') return { ok: false, error: 'format_incompatible' };
  if (manifest.compatibility !== 'wallet-ai') return { ok: false, error: 'compatibility_incompatible' };
  if (manifest.sha256 !== null && manifest.sha256 !== undefined && !isHexSha256(manifest.sha256)) return { ok: false, error: 'sha256_invalid' };
  if (!Number.isSafeInteger(manifest.contextLength) || manifest.contextLength < 256 || manifest.contextLength > 1_048_576) return { ok: false, error: 'context_length_invalid' };
  if (typeof manifest.minimumRuntimeVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(manifest.minimumRuntimeVersion)) return { ok: false, error: 'runtime_version_invalid' };
  if (typeof manifest.enabled !== 'boolean') return { ok: false, error: 'enabled_invalid' };
  if (compareVersion(WALLET_AI_RUNTIME_VERSION, manifest.minimumRuntimeVersion) < 0) return { ok: false, error: 'runtime_too_old' };
  return { ok: true, manifest: {
    modelFile: manifest.modelFile,
    format: manifest.format,
    compatibility: manifest.compatibility,
    sha256: manifest.sha256 || null,
    contextLength: manifest.contextLength,
    minimumRuntimeVersion: manifest.minimumRuntimeVersion,
    enabled: manifest.enabled,
  } };
}

export function readManifest(modelDir) {
  const manifestPath = path.join(modelDir, MANIFEST_NAME);
  if (!fs.existsSync(manifestPath)) return { ok: false, error: 'manifest_missing' };
  try { return validateManifestShape(JSON.parse(fs.readFileSync(manifestPath, 'utf8'))); }
  catch { return { ok: false, error: 'manifest_invalid' }; }
}

export async function sha256File(filename) {
  const hash = crypto.createHash('sha256');
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(filename);
    stream.on('data', (chunk) => hash.update(chunk)); stream.on('end', resolve); stream.on('error', reject);
  });
  return hash.digest('hex');
}

export function inspectGgufHeader(filename) {
  let fd;
  try {
    const stat = fs.statSync(filename);
    if (!stat.isFile() || stat.size < 24) return { ok: false, error: 'gguf_too_small' };
    fd = fs.openSync(filename, 'r');
    const header = Buffer.alloc(24);
    if (fs.readSync(fd, header, 0, 24, 0) !== 24) return { ok: false, error: 'gguf_header_short' };
    if (header.subarray(0, 4).toString('ascii') !== 'GGUF') return { ok: false, error: 'gguf_magic_invalid' };
    const version = header.readUInt32LE(4);
    if (version < 2 || version > 3) return { ok: false, error: 'gguf_version_unsupported' };
    const tensorCount = header.readBigUInt64LE(8);
    const metadataCount = header.readBigUInt64LE(16);
    return { ok: true, version, tensorCount: tensorCount.toString(), metadataCount: metadataCount.toString(), bytes: stat.size };
  } catch { return { ok: false, error: 'gguf_unreadable' }; }
  finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
}

export async function verifyInstalledModel(modelDir) {
  const parsed = readManifest(modelDir);
  if (!parsed.ok) return parsed.error === 'manifest_missing' ? result('not_installed', parsed.error) : result('incompatible', parsed.error);
  const manifest = parsed.manifest;
  if (!manifest.enabled) return result('not_installed', 'manifest_disabled', { manifest });
  const modelPath = path.resolve(modelDir, manifest.modelFile);
  if (path.dirname(modelPath) !== path.resolve(modelDir)) return result('incompatible', 'model_path_invalid', { manifest });
  if (!fs.existsSync(modelPath)) return result('not_installed', 'model_missing', { manifest });
  const header = inspectGgufHeader(modelPath);
  if (!header.ok) return result('corrupt', header.error, { manifest });
  const actualSha256 = await sha256File(modelPath);
  if (manifest.sha256 && !crypto.timingSafeEqual(Buffer.from(manifest.sha256.toLowerCase()), Buffer.from(actualSha256.toLowerCase()))) return result('corrupt', 'sha256_mismatch', { manifest });
  return result('ready', '', { manifest: { ...manifest, sha256: actualSha256 }, header });
}

function resolvePackageSelection(selectionPath) {
  const absolute = path.resolve(selectionPath);
  if (!fs.existsSync(absolute)) return { ok: false, error: 'selection_missing' };
  const stat = fs.statSync(absolute);
  if (stat.isDirectory()) return { manifestPath: path.join(absolute, MANIFEST_NAME) };
  if (path.basename(absolute).toLowerCase() === MANIFEST_NAME) return { manifestPath: absolute };
  if (absolute.toLowerCase().endsWith('.gguf')) {
    const candidates = [path.join(path.dirname(absolute), MANIFEST_NAME), `${absolute}.manifest.json`, path.join(path.dirname(absolute), `${path.basename(absolute, path.extname(absolute))}.manifest.json`)];
    const manifestPath = candidates.find((candidate) => fs.existsSync(candidate));
    return manifestPath ? { manifestPath, selectedModelPath: absolute } : { ok: false, error: 'companion_manifest_required' };
  }
  return { ok: false, error: 'unsupported_selection' };
}

export async function replaceInstalledModel({ modelDir, selectionPath, validateCandidate }) {
  const resolved = resolvePackageSelection(selectionPath);
  if (resolved.ok === false || !resolved.manifestPath || !fs.existsSync(resolved.manifestPath)) return result('incompatible', resolved.error || 'manifest_missing');
  let candidateRaw;
  try { candidateRaw = JSON.parse(fs.readFileSync(resolved.manifestPath, 'utf8')); } catch { return result('incompatible', 'manifest_invalid'); }
  const parsed = validateManifestShape(candidateRaw);
  if (!parsed.ok || parsed.manifest.enabled !== true) return result('incompatible', parsed.error || 'manifest_disabled');
  const packageDir = path.dirname(resolved.manifestPath);
  const sourceModel = resolved.selectedModelPath || path.join(packageDir, parsed.manifest.modelFile);
  if (!fs.existsSync(sourceModel) || !fs.statSync(sourceModel).isFile()) return result('not_installed', 'model_missing');
  if (path.resolve(path.dirname(sourceModel)) !== path.resolve(packageDir)) return result('incompatible', 'model_outside_package');
  const header = inspectGgufHeader(sourceModel);
  if (!header.ok) return result('corrupt', header.error);
  const actualSha256 = await sha256File(sourceModel);
  if (parsed.manifest.sha256 && parsed.manifest.sha256.toLowerCase() !== actualSha256.toLowerCase()) return result('corrupt', 'sha256_mismatch');

  fs.mkdirSync(modelDir, { recursive: true, mode: 0o700 });
  const parent = path.dirname(modelDir);
  const stageDir = fs.mkdtempSync(path.join(parent, '.wallet-model-stage-'));
  const backupDir = `${modelDir}.backup-${crypto.randomBytes(6).toString('hex')}`;
  try {
    const stagedModel = path.join(stageDir, ACTIVE_MODEL_NAME);
    fs.copyFileSync(sourceModel, stagedModel, fs.constants.COPYFILE_EXCL);
    const activeManifest = { ...parsed.manifest, modelFile: ACTIVE_MODEL_NAME, sha256: actualSha256, enabled: true };
    fs.writeFileSync(path.join(stageDir, MANIFEST_NAME), `${JSON.stringify(activeManifest, null, 2)}\n`, { mode: 0o600 });
    const stagedVerification = await verifyInstalledModel(stageDir);
    if (stagedVerification.status !== 'ready') return stagedVerification;
    if (typeof validateCandidate === 'function') {
      const runtimeValidation = await validateCandidate(stageDir, stagedVerification);
      if (!runtimeValidation?.ok) return result('incompatible', runtimeValidation?.error || 'runtime_validation_failed');
    }

    const activeExists = fs.existsSync(modelDir);
    if (activeExists) fs.renameSync(modelDir, backupDir);
    try { fs.renameSync(stageDir, modelDir); }
    catch (error) { if (activeExists && fs.existsSync(backupDir) && !fs.existsSync(modelDir)) fs.renameSync(backupDir, modelDir); throw error; }
    if (fs.existsSync(backupDir)) fs.rmSync(backupDir, { recursive: true, force: true });
    return await verifyInstalledModel(modelDir);
  } catch (error) {
    return result('corrupt', error instanceof Error ? error.message : 'replacement_failed');
  } finally {
    if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true });
  }
}

export function ensureModelDirectory(modelDir, seedManifestPath) {
  fs.mkdirSync(modelDir, { recursive: true, mode: 0o700 });
  const target = path.join(modelDir, MANIFEST_NAME);
  if (!fs.existsSync(target) && seedManifestPath && fs.existsSync(seedManifestPath)) fs.copyFileSync(seedManifestPath, target, fs.constants.COPYFILE_EXCL);
  return modelDir;
}
