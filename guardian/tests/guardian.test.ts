import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMerchantDescriptor } from '../src/normalize.ts';
import { assertSafeResearchUrl } from '../src/security.ts';
import { detectSubscription } from '../src/signals.ts';
import { GuardianDatabase } from '../src/database.ts';
import { GuardianEngine } from '../src/engine.ts';
import { startGuardianServer } from '../src/server.ts';
import type { GuardianTransactionInput } from '../src/types.ts';

function tx(id: string, merchant: string, amountMinor: number, createdAt: string): GuardianTransactionInput {
  return { id, walletId: 'wallet-a', type: 'payment_sent', status: 'completed', amountMinor, currency: 'USD', createdAt, merchantDescriptor: merchant, counterpartyDisplayName: merchant };
}

test('merchant normalization removes processor/noise safely', () => {
  assert.equal(normalizeMerchantDescriptor('PAYPAL * OPENAI*CHATGPT REF 88392011'), 'OPENAI CHATGPT');
});

test('research SSRF guard blocks loopback/private IPs', async () => {
  await assert.rejects(() => assertSafeResearchUrl('https://127.0.0.1/admin'), /blocked/i);
  await assert.rejects(() => assertSafeResearchUrl('http://example.com'), /HTTPS/i);
});

test('subscription detector identifies a regular monthly pattern and price change', () => {
  const history = [
    tx('a', 'OpenAI', 1999, '2026-05-01T10:00:00.000Z'),
    tx('b', 'OpenAI', 1999, '2026-05-31T10:00:00.000Z'),
    tx('c', 'OpenAI', 2299, '2026-06-30T10:00:00.000Z'),
  ];
  const signal = detectSubscription(history);
  assert.equal(signal.possible, true);
  assert.equal(signal.priceChangeMinor, 300);
  assert.ok(signal.nextExpectedAt);
});

test('Guardian keeps intelligence local and performs deterministic totals', async () => {
  const database = new GuardianDatabase({ filename: ':memory:' });
  const engine = new GuardianEngine(database);
  await engine.ingestMany([
    tx('a', 'OPENAI*CHATGPT', 2000, new Date().toISOString()),
    tx('b', 'AWS', 3200, new Date().toISOString()),
  ], false);
  const answer = engine.query('wallet-a', 'How much did I spend on AI and cloud this month?');
  assert.match(answer.answer, /52\.00|\$52\.00/);
  assert.equal(answer.transactionIds.length, 2);
  const row = database.db.prepare('SELECT COUNT(*) AS count FROM transactions').get() as { count: number };
  assert.equal(row.count, 2);
  database.close();
});

test('Guardian HTTP server is loopback-token protected and rejects cross-wallet batches', async () => {
  const database = new GuardianDatabase({ filename: ':memory:' });
  const engine = new GuardianEngine(database);
  const token = 'x'.repeat(48);
  const { server, port } = await startGuardianServer({ token, engine, firstPort: 48970, portAttempts: 5 });
  try {
    const denied = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(denied.status, 403);
    const ok = await fetch(`http://127.0.0.1:${port}/health`, { headers: { 'x-wallet-guardian-token': token } });
    assert.equal(ok.status, 200);
    const health = await ok.json() as { version?: string; authority?: string; bind?: string };
    assert.deepEqual(health, { status: 'ready', version: '7.1.0', authority: 'intelligence_only', bind: '127.0.0.1' });
    const mixed = await fetch(`http://127.0.0.1:${port}/v1/transactions/ingest`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-wallet-guardian-token': token },
      body: JSON.stringify({ allowResearch: false, transactions: [tx('a', 'OpenAI', 1000, new Date().toISOString()), { ...tx('b', 'AWS', 1000, new Date().toISOString()), walletId: 'wallet-b' }] }),
    });
    assert.equal(mixed.status, 400);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    database.close();
  }
});

test('Money Map and first-time queries use outgoing spending only', async () => {
  const database = new GuardianDatabase({ filename: ':memory:' });
  const engine = new GuardianEngine(database);
  const now = new Date().toISOString();
  await engine.ingestMany([
    tx('spend-1', 'OPENAI*CHATGPT', 2000, now),
    { ...tx('deposit-1', 'AWS', 500000, now), type: 'deposit' },
  ], false);
  const map = engine.moneyMap('wallet-a');
  assert.equal(map.reduce((count, category) => count + category.transactionCount, 0), 1);
  assert.equal(map.some((category) => category.merchants.some((merchant) => merchant.normalizedMerchant === 'AWS')), false);
  const firstTime = engine.query('wallet-a', 'What companies did I pay for the first time this month?');
  assert.deepEqual(firstTime.transactionIds, ['spend-1']);
  database.close();
});


test('Wallet AI deterministic spending questions handle month totals, growth and biggest merchants', async () => {
  const database = new GuardianDatabase({ filename: ':memory:' });
  const engine = new GuardianEngine(database);
  const now = new Date();
  const current = new Date(now.getFullYear(), now.getMonth(), Math.min(10, now.getDate()), 12).toISOString();
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 10, 12).toISOString();
  await engine.ingestMany([
    tx('current-openai', 'OPENAI*CHATGPT', 8000, current),
    tx('current-aws', 'AWS', 4000, current),
    tx('previous-openai', 'OPENAI*CHATGPT', 1000, previous),
  ], false);
  const total = engine.query('wallet-a', 'How much did I spend this month?');
  assert.match(total.answer, /120\.00|\$120\.00/);
  assert.equal(total.transactionIds.includes('previous-openai'), false);
  const biggest = engine.query('wallet-a', 'Show my biggest merchants');
  assert.equal(biggest.transactionIds[0], 'current-openai');
  assert.match(biggest.answer, /biggest merchants/i);
  const growth = engine.query('wallet-a', 'What category increased the most?');
  assert.match(growth.answer, /increased the most|positive category increase/i);
  database.close();
});

test('clearing one wallet keeps other wallet transactions and referenced merchant cache intact', async () => {
  const database = new GuardianDatabase({ filename: ':memory:' });
  const engine = new GuardianEngine(database);
  const now = new Date().toISOString();
  await engine.ingestMany([
    tx('a-only', 'OPENAI*CHATGPT', 2000, now),
    { ...tx('b-only', 'AWS', 3200, now), walletId: 'wallet-b' },
  ], false);
  assert.ok(database.getMerchant('AWS'));
  engine.clearLocalIntelligence('wallet-a');
  assert.equal(database.listTransactions('wallet-a').length, 0);
  assert.equal(database.listTransactions('wallet-b').length, 1);
  assert.ok(database.getMerchant('AWS'));
  database.close();
});
