import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { createAutoPayHost } from '../electron/autopay-main.mjs';

function fakeSafeStorage() {
  const values = new Map();
  return {
    isEncryptionAvailable: () => true,
    encryptString(value) {
      const key = crypto.createHash('sha256').update(`${value}:${crypto.randomUUID()}`).digest('hex');
      values.set(key, value);
      return Buffer.from(key, 'utf8');
    },
    decryptString(buffer) { return values.get(buffer.toString('utf8')) || ''; },
  };
}

function sampleRule(walletId = 'wallet-A') {
  const local = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const startDate = new Date(local.getTime() - local.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  return {
    id: 'rule-rent', walletId, recipientId: 'recipient-alex', recipientDisplayName: 'Alex',
    recipientMaskedIdentifier: '+91 •••• 1234', amountMinor: 1500000, currency: 'INR',
    frequency: { kind: 'monthly', day: 1, missingDayPolicy: 'last_day' }, startDate,
    paymentTime: '09:00', timezone: 'Asia/Kolkata', purpose: 'Rent',
    autopayAuthorizationId: 'auth-rent', status: 'active', failureCount: 0, history: [],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

test('background host encrypts scoped execution credential and shuts scheduler down cleanly', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-autopay-host-'));
  const powerMonitor = new EventEmitter();
  const loginCalls = [];
  const app = { isPackaged: false, getPath: (name) => name === 'userData' ? dir : dir, setLoginItemSettings: (value) => loginCalls.push(value) };
  const host = createAutoPayHost({ app, Notification: null, powerMonitor, safeStorage: fakeSafeStorage() });
  const configured = host.configure({ backendUrl: 'http://127.0.0.1:3000' });
  assert.equal(configured.configured, true);
  assert.equal(host.scheduler.running, true);
  const credential = `credential_${'x'.repeat(40)}`;
  await host.handle({ operation: 'create', rule: sampleRule(), executionCredential: credential });
  const credentialFile = path.join(dir, 'secure', 'autopay-credentials.json');
  const serialized = fs.readFileSync(credentialFile, 'utf8');
  assert.equal(serialized.includes(credential), false);
  host.stop();
  assert.equal(host.scheduler.running, false);
  assert.equal(host.scheduler.timer, null);
  assert.equal(powerMonitor.listenerCount('resume'), 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Windows startup setting is per-user and opt-in through Electron login-item settings', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-autopay-login-'));
  const powerMonitor = new EventEmitter();
  const calls = [];
  const app = { isPackaged: false, getPath: () => dir, setLoginItemSettings: (value) => calls.push(value) };
  const original = process.platform;
  Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
  try {
    const host = createAutoPayHost({ app, Notification: null, powerMonitor, safeStorage: fakeSafeStorage() });
    host.configure({ backendUrl: '' });
    assert.equal(calls.at(-1)?.openAtLogin, false);
    await host.handle({ operation: 'settings:update', patch: { startWithWindows: true } });
    assert.equal(calls.at(-1)?.openAtLogin, true);
    assert.deepEqual(calls.at(-1)?.args, ['--background']);
    host.stop();
  } finally {
    Object.defineProperty(process, 'platform', { value: original, configurable: true });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
