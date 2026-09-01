import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MANIFEST_NAME, replaceInstalledModel, verifyInstalledModel } from '../runtime/gguf-manager.mjs';

function makeGguf(filename, marker = 1) {
  const header = Buffer.alloc(24); header.write('GGUF', 0, 'ascii'); header.writeUInt32LE(3, 4); header.writeBigUInt64LE(BigInt(marker), 8); header.writeBigUInt64LE(0n, 16);
  fs.writeFileSync(filename, Buffer.concat([header, Buffer.alloc(64, marker)]));
}
function manifest(modelFile = 'candidate.gguf', overrides = {}) { return { modelFile, format: 'GGUF', compatibility: 'wallet-ai', sha256: null, contextLength: 2048, minimumRuntimeVersion: '1.0.0', enabled: true, ...overrides }; }
function temp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-gguf-test-')); }

test('missing model is handled without crashing WALLET', async () => {
  const root = temp(); const modelDir = path.join(root, 'Wallet GGUF'); fs.mkdirSync(modelDir); fs.writeFileSync(path.join(modelDir, MANIFEST_NAME), JSON.stringify(manifest('wallet-model.gguf', { enabled: false })));
  assert.equal((await verifyInstalledModel(modelDir)).status, 'not_installed'); fs.rmSync(root, { recursive: true, force: true });
});

test('corrupt GGUF is rejected', async () => {
  const root = temp(); const modelDir = path.join(root, 'Wallet GGUF'); fs.mkdirSync(modelDir); fs.writeFileSync(path.join(modelDir, 'wallet-model.gguf'), 'not a gguf'); fs.writeFileSync(path.join(modelDir, MANIFEST_NAME), JSON.stringify(manifest('wallet-model.gguf')));
  assert.equal((await verifyInstalledModel(modelDir)).status, 'corrupt'); fs.rmSync(root, { recursive: true, force: true });
});

test('compatible GGUF with matching SHA-256 is accepted', async () => {
  const root = temp(); const modelDir = path.join(root, 'Wallet GGUF'); fs.mkdirSync(modelDir); const file = path.join(modelDir, 'wallet-model.gguf'); makeGguf(file); const sha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); fs.writeFileSync(path.join(modelDir, MANIFEST_NAME), JSON.stringify(manifest('wallet-model.gguf', { sha256 })));
  const result = await verifyInstalledModel(modelDir); assert.equal(result.status, 'ready'); assert.equal(result.manifest.sha256, sha256); fs.rmSync(root, { recursive: true, force: true });
});

test('incompatible manifest is rejected', async () => {
  const root = temp(); const modelDir = path.join(root, 'Wallet GGUF'); fs.mkdirSync(modelDir); makeGguf(path.join(modelDir, 'wallet-model.gguf')); fs.writeFileSync(path.join(modelDir, MANIFEST_NAME), JSON.stringify(manifest('wallet-model.gguf', { compatibility: 'other-product' })));
  assert.equal((await verifyInstalledModel(modelDir)).status, 'incompatible'); fs.rmSync(root, { recursive: true, force: true });
});

test('failed replacement preserves previous valid model', async () => {
  const root = temp(); const modelDir = path.join(root, 'Wallet GGUF'); fs.mkdirSync(modelDir); const old = path.join(modelDir, 'wallet-model.gguf'); makeGguf(old, 7); const oldHash = crypto.createHash('sha256').update(fs.readFileSync(old)).digest('hex'); fs.writeFileSync(path.join(modelDir, MANIFEST_NAME), JSON.stringify(manifest('wallet-model.gguf', { sha256: oldHash })));
  const pkg = path.join(root, 'package'); fs.mkdirSync(pkg); fs.writeFileSync(path.join(pkg, 'candidate.gguf'), 'bad model'); fs.writeFileSync(path.join(pkg, MANIFEST_NAME), JSON.stringify(manifest()));
  assert.equal((await replaceInstalledModel({ modelDir, selectionPath: path.join(pkg, MANIFEST_NAME) })).status, 'corrupt');
  const after = await verifyInstalledModel(modelDir); assert.equal(after.status, 'ready'); assert.equal(after.manifest.sha256, oldHash); fs.rmSync(root, { recursive: true, force: true });
});

test('validated replacement swaps atomically and hashes the active model', async () => {
  const root = temp(); const modelDir = path.join(root, 'Wallet GGUF'); fs.mkdirSync(modelDir); makeGguf(path.join(modelDir, 'wallet-model.gguf'), 3); fs.writeFileSync(path.join(modelDir, MANIFEST_NAME), JSON.stringify(manifest('wallet-model.gguf')));
  const pkg = path.join(root, 'package'); fs.mkdirSync(pkg); const candidate = path.join(pkg, 'candidate.gguf'); makeGguf(candidate, 9); fs.writeFileSync(path.join(pkg, MANIFEST_NAME), JSON.stringify(manifest()));
  const result = await replaceInstalledModel({ modelDir, selectionPath: path.join(pkg, MANIFEST_NAME) }); assert.equal(result.status, 'ready'); assert.equal(result.manifest.modelFile, 'wallet-model.gguf'); assert.match(result.manifest.sha256, /^[a-f0-9]{64}$/); fs.rmSync(root, { recursive: true, force: true });
});

test('runtime test-load rejection preserves previous valid model', async () => {
  const root = temp();
  const modelDir = path.join(root, 'Wallet GGUF');
  fs.mkdirSync(modelDir);
  const old = path.join(modelDir, 'wallet-model.gguf');
  makeGguf(old, 11);
  const oldHash = crypto.createHash('sha256').update(fs.readFileSync(old)).digest('hex');
  fs.writeFileSync(path.join(modelDir, MANIFEST_NAME), JSON.stringify(manifest('wallet-model.gguf', { sha256: oldHash })));

  const pkg = path.join(root, 'package');
  fs.mkdirSync(pkg);
  const candidate = path.join(pkg, 'candidate.gguf');
  makeGguf(candidate, 12);
  fs.writeFileSync(path.join(pkg, MANIFEST_NAME), JSON.stringify(manifest()));

  const result = await replaceInstalledModel({
    modelDir,
    selectionPath: path.join(pkg, MANIFEST_NAME),
    validateCandidate: async () => ({ ok: false, error: 'runtime_rejected' }),
  });
  assert.equal(result.status, 'incompatible');
  const after = await verifyInstalledModel(modelDir);
  assert.equal(after.status, 'ready');
  assert.equal(after.manifest.sha256, oldHash);
  fs.rmSync(root, { recursive: true, force: true });
});
