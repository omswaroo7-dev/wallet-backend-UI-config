import assert from 'node:assert/strict';
import test from 'node:test';
import type { WalletTransaction } from '../src/api/types.ts';
import { deriveAttentionItems, detectDuplicateRisk, detectPreflightDuplicateRisk, isFinalStatus, isUncertainStatus, recipientTrustFor, safeRetryMessage, translateFailure } from '../src/recovery/recoveryEngine.ts';
import { compareQr, decodePaymentQr } from '../src/recovery/qrSafety.ts';
import { buildCasePackageHtml } from '../src/recovery/evidenceVault.ts';
import { parseStatementCsv, reconcileStatement } from '../src/recovery/reconciliation.ts';

const tx = (overrides: Partial<WalletTransaction> = {}): WalletTransaction => ({
  id: 'tx-1', walletId: 'wallet-A', type: 'payment_sent', status: 'pending', currency: 'INR', amountMinor: -500000,
  createdAt: '2026-08-29T14:00:00.000Z', counterpartyDisplayName: 'ABC Store', recipientId: 'recipient-1', paymentAddress: 'abc@upi',
  ...overrides,
});

test('recovery status classification keeps uncertain and final states distinct', () => {
  assert.equal(isUncertainStatus('pending'), true);
  assert.equal(isUncertainStatus('unknown'), true);
  assert.equal(isFinalStatus('completed'), true);
  assert.equal(isFinalStatus('failed'), true);
  assert.equal(isFinalStatus('pending'), false);
});

test('safe retry shield blocks uncertain payments and duplicate-like retries', () => {
  const current = tx();
  const previous = tx({ id: 'tx-0', status: 'completed', createdAt: '2026-08-29T13:58:00.000Z' });
  const duplicate = detectDuplicateRisk(current, [current, previous]);
  assert.equal(duplicate.possible, true);
  assert.equal(safeRetryMessage(current, null, duplicate).block, true);
  assert.match(safeRetryMessage(current, null, duplicate).title, /duplicate/i);
  assert.equal(safeRetryMessage(tx({ status: 'completed' }), { transactionId: 'tx-1', walletId: 'wallet-A', status: 'completed', createdAt: '2026-08-29T14:00:00.000Z', updatedAt: '2026-08-29T14:01:00.000Z', references: {}, userActionRequired: false, retryAllowed: true, retryRisk: 'none', wrongTransferReportAllowed: false }, { possible: false }).block, false);
});

test('duplicate detection is wallet scoped and does not flag dissimilar payments', () => {
  const current = tx();
  assert.equal(detectDuplicateRisk(current, [current, tx({ id: 'other-wallet', walletId: 'wallet-B', createdAt: '2026-08-29T14:01:00.000Z' })]).possible, false);
  assert.equal(detectDuplicateRisk(current, [current, tx({ id: 'different-amount', amountMinor: -550000, createdAt: '2026-08-29T14:01:00.000Z' })]).possible, false);
  assert.equal(detectDuplicateRisk(current, [current, tx({ id: 'far-away', createdAt: '2026-08-29T12:00:00.000Z' })]).possible, false);
});


test('preflight duplicate risk checks the loaded same-wallet payment before financial confirmation', () => {
  const now = Date.parse('2026-08-29T14:05:00.000Z');
  const recent = tx({ id: 'recent-paid', status: 'pending', createdAt: '2026-08-29T14:02:00.000Z' });
  assert.equal(detectPreflightDuplicateRisk('wallet-A', 'recipient-1', 500000, 'INR', [recent], now).possible, true);
  assert.equal(detectPreflightDuplicateRisk('wallet-B', 'recipient-1', 500000, 'INR', [recent], now).possible, false);
  assert.equal(detectPreflightDuplicateRisk('wallet-A', 'recipient-1', 700000, 'INR', [recent], now).possible, false);
});

test('recipient trust distinguishes first payment, known recipient, and large deviation', () => {
  assert.equal(recipientTrustFor('new-recipient', 500000, 'INR', []).previousSuccessfulPayments, 0);
  const history = [
    tx({ id: 'h1', status: 'completed', amountMinor: -50000, createdAt: '2026-07-10T12:00:00.000Z' }),
    tx({ id: 'h2', status: 'completed', amountMinor: -150000, createdAt: '2026-08-10T12:00:00.000Z' }),
  ];
  const trust = recipientTrustFor('recipient-1', 5000000, 'INR', [...history, tx({ id: 'other-wallet-history', walletId: 'wallet-B', status: 'completed', amountMinor: -9900000 })], 'wallet-A');
  assert.equal(trust.previousSuccessfulPayments, 2);
  assert.equal(trust.largeDeviation, true);
  assert.equal(trust.minAmountMinor, 50000);
  assert.equal(trust.maxAmountMinor, 150000);
});

test('QR safety detects amount mismatch, recipient mismatch and malformed payloads', () => {
  const qr = decodePaymentQr('upi://pay?pa=abc%40upi&pn=ABC%20Store&am=2559.25&cu=INR&tr=order-123');
  assert.equal(qr.recipientAddress, 'abc@upi');
  assert.equal(qr.dynamic, true);
  assert.equal(compareQr(qr, 2559.25, 'abc@upi').amountMismatch, false);
  assert.equal(compareQr(qr, 2560, 'abc@upi').amountMismatch, true);
  assert.equal(compareQr(qr, 2559.25, 'different@upi').recipientMismatch, true);
  assert.throws(() => decodePaymentQr('javascript:alert(1)'), /not supported/i);
  assert.throws(() => decodePaymentQr('not-a-payment-uri'), /malformed/i);
});

test('attention center derives only actionable loaded states', () => {
  const items = deriveAttentionItems([
    tx({ id: 'pending' }),
    tx({ id: 'failed', status: 'failed', recovery: { transactionId: 'failed', walletId: 'wallet-A', status: 'failed', createdAt: '2026-08-29T13:00:00.000Z', updatedAt: '2026-08-29T14:00:00.000Z', failureCode: 'UPI_PSP_TIMEOUT', references: {}, userActionRequired: false, retryAllowed: true, retryRisk: 'none', wrongTransferReportAllowed: false } }),
    tx({ id: 'done', status: 'completed' }),
  ]);
  assert.ok(items.some((item) => item.kind === 'payment_pending'));
  assert.ok(items.some((item) => item.kind === 'payment_failed'));
  assert.ok(!items.some((item) => item.transactionId === 'done'));
  assert.match(translateFailure('UPI_PSP_TIMEOUT'), /did not respond/i);
});

test('case package escapes external text and redacts secret-like notes', () => {
  const html = buildCasePackageHtml({
    walletId: 'wallet-A', transactionId: 'tx-1', title: '<script>alert(1)</script>', amount: '₹5,000', status: 'pending', createdAt: '29/08/2026',
    references: [['UTR', 'safe-utr-123'], ['Authorization', 'Bearer SUPERSECRET']], timeline: [{ at: '29/08/2026', label: '<img src=x onerror=alert(1)>' }], supportCaseIds: ['case-1'],
    evidence: [{ id: 'e1', walletId: 'wallet-A', transactionId: 'tx-1', kind: 'note', name: 'note.txt', mime: 'text/plain', size: 20, createdAt: '2026-08-29T14:00:00.000Z', note: 'PIN: 123456' }],
  });
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(!html.includes('Bearer SUPERSECRET'));
  assert.ok(!html.includes('PIN: 123456'));
  assert.match(html, /redacted from export/i);
});

test('statement parsing respects currency fraction digits and reconciliation never crosses wallets', async () => {
  const file = new File(['date,amount,currency,description,reference\n2026-08-29,5000,INR,ABC Store,UTR-1\n2026-08-29,1234,JPY,Tokyo Shop,JPY-1\n'], 'statement.csv', { type: 'text/csv' });
  const rows = await parseStatementCsv(file);
  assert.equal(rows[0].amountMinor, 500000);
  assert.equal(rows[1].amountMinor, 1234);
  const transactions = [
    tx({ id: 'wallet-a-match', reference: 'UTR-1', status: 'completed' }),
    tx({ id: 'wallet-b-match', walletId: 'wallet-B', reference: 'UTR-1', status: 'completed' }),
  ];
  const result = reconcileStatement([rows[0]], 'wallet-A', transactions)[0];
  assert.equal(result.outcome, 'matched');
  assert.deepEqual(result.transactionIds, ['wallet-a-match']);
});
