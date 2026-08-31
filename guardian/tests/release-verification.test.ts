import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { GuardianDatabase } from '../src/database.ts';
import { GuardianEngine } from '../src/engine.ts';
import { classifyMerchant } from '../src/classifier.ts';
import { isBlockedIp } from '../src/security.ts';
import { startGuardianServer } from '../src/server.ts';
import type { GuardianTransactionInput } from '../src/types.ts';

function tx(id: string, walletId: string, merchant: string, amountMinor = 2000, type = 'payment_sent'): GuardianTransactionInput {
  return { id, walletId, type, status: 'completed', amountMinor, currency: 'USD', createdAt: new Date().toISOString(), merchantDescriptor: merchant, counterpartyDisplayName: merchant };
}

async function closeServer(server: http.Server): Promise<void> {
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

const auth = (token: string) => ({ 'x-wallet-guardian-token': token });

test('health contract reports 7.1.0, intelligence_only, loopback, and denies unauthenticated clients with 403', async () => {
  const database = new GuardianDatabase({ filename: ':memory:' });
  const token = 'h'.repeat(48);
  const { server, port } = await startGuardianServer({ token, engine: new GuardianEngine(database), firstPort: 49110, portAttempts: 8 });
  try {
    const address = server.address();
    assert.equal(typeof address === 'object' && address?.address, '127.0.0.1');
    assert.equal((await fetch(`http://127.0.0.1:${port}/health`)).status, 403);
    const response = await fetch(`http://127.0.0.1:${port}/health`, { headers: auth(token) });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ready', version: '7.1.0', authority: 'intelligence_only', bind: '127.0.0.1' });
  } finally { await closeServer(server); database.close(); }
});

test('dynamic port fallback survives a preferred-port collision', async () => {
  const blocker = http.createServer((_req, res) => res.end('occupied'));
  await new Promise<void>((resolve) => blocker.listen(49130, '127.0.0.1', resolve));
  const database = new GuardianDatabase({ filename: ':memory:' });
  const token = 'p'.repeat(48);
  try {
    const { server, port } = await startGuardianServer({ token, engine: new GuardianEngine(database), firstPort: 49130, portAttempts: 5 });
    try {
      assert.notEqual(port, 49130);
      assert.equal((await fetch(`http://127.0.0.1:${port}/health`, { headers: auth(token) })).status, 200);
    } finally { await closeServer(server); }
  } finally { await closeServer(blocker); database.close(); }
});

test('SQLite merchant intelligence persists across restart in a temporary database', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-guardian-persist-'));
  const filename = path.join(dir, 'guardian-test.sqlite');
  try {
    const first = new GuardianDatabase({ filename });
    const intel = classifyMerchant('OPENAI CHATGPT');
    first.saveMerchant(intel);
    first.close();
    const second = new GuardianDatabase({ filename });
    const persisted = second.getMerchant('OPENAI CHATGPT');
    assert.ok(persisted);
    assert.equal(persisted.normalizedMerchant, intel.normalizedMerchant);
    assert.equal(persisted.canonicalName, intel.canonicalName);
    assert.equal(persisted.primaryCategory, intel.primaryCategory);
    assert.equal(persisted.confidence, intel.confidence);
    assert.deepEqual(persisted.tags, intel.tags);
    second.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('deterministic merchant fixtures classify known merchants without fabricating an unresolved company', () => {
  const openai = classifyMerchant('OPENAI CHATGPT');
  const swiggy = classifyMerchant('SWIGGY');
  const unknown = classifyMerchant('XYZUNKNOWN938573');
  assert.equal(openai.canonicalName, 'Openai Chatgpt');
  assert.equal(openai.primaryCategory, 'AI & Cloud');
  assert.equal(swiggy.primaryCategory, 'Food & Dining');
  assert.equal(unknown.primaryCategory, 'Uncategorized');
  assert.equal(unknown.confidence, 'low');
  assert.equal(unknown.description, undefined);
  assert.equal(unknown.website, undefined);
  assert.deepEqual(unknown.sources, []);
});

test('wallet isolation is fail-closed across transaction detail, monitoring, timeline, money map, and Wallet AI', async () => {
  const database = new GuardianDatabase({ filename: ':memory:' });
  const engine = new GuardianEngine(database);
  await engine.ingestMany([tx('a-only', 'wallet-A', 'OPENAI*CHATGPT'), tx('b-only', 'wallet-B', 'SWIGGY')], false);
  assert.equal(engine.intelligenceFor('wallet-B', 'a-only'), null);
  assert.equal(engine.timeline('wallet-B').some((item) => item.transactionId === 'a-only'), false);
  assert.equal(engine.monitor('wallet-B').transactionsAnalyzed, 1);
  assert.equal(engine.moneyMap('wallet-B').some((category) => category.merchants.some((merchant) => merchant.normalizedMerchant.includes('OPENAI'))), false);
  assert.equal(engine.query('wallet-B', 'How much did I spend on AI this month?').transactionIds.includes('a-only'), false);
  database.close();
});

test('HTTP transaction intelligence requires walletId and will not cross wallets', async () => {
  const database = new GuardianDatabase({ filename: ':memory:' });
  const engine = new GuardianEngine(database);
  await engine.ingestMany([tx('secret-a', 'wallet-A', 'OPENAI')], false);
  const token = 'w'.repeat(48);
  const { server, port } = await startGuardianServer({ token, engine, firstPort: 49150, portAttempts: 5 });
  try {
    const missingWallet = await fetch(`http://127.0.0.1:${port}/v1/transactions/secret-a/intelligence`, { headers: auth(token) });
    assert.equal(missingWallet.status, 400);
    const crossWallet = await fetch(`http://127.0.0.1:${port}/v1/transactions/secret-a/intelligence?walletId=wallet-B`, { headers: auth(token) });
    assert.deepEqual(await crossWallet.json(), { unavailable: true });
    const correctWallet = await fetch(`http://127.0.0.1:${port}/v1/transactions/secret-a/intelligence?walletId=wallet-A`, { headers: auth(token) });
    assert.equal((await correctWallet.json() as { walletId?: string }).walletId, 'wallet-A');
  } finally { await closeServer(server); database.close(); }
});

test('Guardian HTTP API has no money-authority endpoint', async () => {
  const database = new GuardianDatabase({ filename: ':memory:' });
  const token = 'a'.repeat(48);
  const { server, port } = await startGuardianServer({ token, engine: new GuardianEngine(database), firstPort: 49170, portAttempts: 5 });
  try {
    for (const endpoint of ['/v1/balance', '/v1/ledger', '/v1/payments', '/v1/settlement', '/v1/starter-credit', '/v1/approve-payment']) {
      const response = await fetch(`http://127.0.0.1:${port}${endpoint}`, { method: 'POST', headers: { ...auth(token), 'content-type': 'application/json' }, body: '{}' });
      assert.equal(response.status, 404, endpoint);
    }
  } finally { await closeServer(server); database.close(); }
});

test('SSRF IP guard blocks private, metadata, and IPv4-mapped IPv6 addresses', () => {
  for (const address of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '172.16.0.1', '192.168.1.1', '100.64.0.1', '::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:ac10:1']) assert.equal(isBlockedIp(address), true, address);
  assert.equal(isBlockedIp('8.8.8.8'), false);
  assert.equal(isBlockedIp('2606:4700:4700::1111'), false);
});
