import assert from 'node:assert/strict';
import test from 'node:test';
import { generateMonthlyArchiveHtml } from '../src/archive/monthlyArchive.ts';
import type { WalletTransaction } from '../src/api/types.ts';
import type { GuardianCategory, TransactionIntelligence } from '../src/guardian/types.ts';

const tx = (id: string, currency: string, amountMinor: number, merchant: string): WalletTransaction => ({ id, walletId: 'wallet-A', type: 'payment_sent', status: 'completed', currency, amountMinor, createdAt: new Date(2026, 7, 15, 12).toISOString(), merchantDescriptor: merchant, reference: 'SECRET_REFERENCE_SHOULD_NOT_EXPORT' });
const intel = (id: string, merchant: string, category: GuardianCategory = 'AI & Cloud'): TransactionIntelligence => ({ transactionId: id, walletId: 'wallet-A', normalizedMerchant: merchant.toUpperCase(), merchant: { normalizedMerchant: merchant.toUpperCase(), canonicalName: merchant, primaryCategory: category, tags: [], confidence: 'high', sources: [], description: `${merchant} description` }, likelyPurpose: 'Service payment', confidence: 'high', subscription: { possible: false, confidence: 'low', evidence: [] }, duplicate: { possible: false }, unusual: { unusual: false, score: 0, reasons: [] }, analyzedAt: '2026-08-15T00:00:00.000Z' });

test('offline archive renders real monthly groups without mixing currencies or secret transport fields', () => {
  const transactions = [tx('inr','INR',800000,'OpenAI'), tx('usd','USD',2000,'Claude')];
  const intelligence = { inr: intel('inr','OpenAI'), usd: intel('usd','Claude') };
  const html = generateMonthlyArchiveHtml(transactions, intelligence, { year: 2026, month: 8 });
  assert.match(html, /WALLET Monthly Archive/); assert.match(html, /OpenAI/); assert.match(html, /Claude/); assert.match(html, /INR AI &amp; Cloud|INR AI & Cloud/); assert.match(html, /USD AI &amp; Cloud|USD AI & Cloud/);
  assert.doesNotMatch(html, /SECRET_REFERENCE_SHOULD_NOT_EXPORT/); assert.doesNotMatch(html, /https?:\/\/[^<"']+/); assert.match(html, /Amounts in different currencies are intentionally not combined/);
});
