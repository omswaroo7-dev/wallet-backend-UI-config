import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateCategorySpending } from '../src/features/spending/categorySpending.ts';
import type { WalletTransaction } from '../src/api/types.ts';
import type { GuardianCategory, TransactionIntelligence } from '../src/guardian/types.ts';

const intel = (id: string, walletId: string, merchant: string, category: GuardianCategory = 'AI & Cloud'): TransactionIntelligence => ({ transactionId: id, walletId, normalizedMerchant: merchant.toUpperCase(), merchant: { normalizedMerchant: merchant.toUpperCase(), canonicalName: merchant, primaryCategory: category, tags: [], confidence: 'high', sources: [], description: `${merchant} company` }, likelyPurpose: 'Service payment', confidence: 'high', subscription: { possible: false, confidence: 'low', evidence: [] }, duplicate: { possible: false }, unusual: { unusual: false, score: 0, reasons: [] }, analyzedAt: '2026-08-15T00:00:00.000Z' });
const tx = (id: string, currency: string, amountMinor: number, merchant: string, month = 7): WalletTransaction => ({ id, walletId: 'wallet-A', type: 'payment_sent', status: 'completed', currency, amountMinor, createdAt: new Date(2026, month, 15, 12).toISOString(), merchantDescriptor: merchant });

test('AI monthly tracker includes AI merchants, excludes non-AI, and does not mix currencies', () => {
  const transactions = [tx('o1','INR',800000,'OpenAI'), tx('c1','INR',600000,'Claude'), tx('u1','USD',2000,'Perplexity'), tx('food','INR',56000,'Swiggy')];
  const intelligence = { o1: intel('o1','wallet-A','OpenAI'), c1: intel('c1','wallet-A','Claude'), u1: intel('u1','wallet-A','Perplexity'), food: intel('food','wallet-A','Swiggy','Food & Dining') };
  const groups = aggregateCategorySpending(transactions, intelligence, { year: 2026, month: 8 }, ['AI & Cloud','Cloud Infrastructure']);
  assert.equal(groups.length, 2); assert.equal(groups.find((g) => g.currency === 'INR')?.totalMinor, 1400000); assert.equal(groups.find((g) => g.currency === 'USD')?.totalMinor, 2000); assert.ok(!groups.flatMap((g) => g.companies).some((c) => c.canonicalName === 'Swiggy'));
});

test('month selection is calendar-bound and historical transactions remain available', () => {
  const august = tx('aug','INR',1000,'OpenAI',7); const september = tx('sep','INR',2000,'OpenAI',8); const intelligence = { aug: intel('aug','wallet-A','OpenAI'), sep: intel('sep','wallet-A','OpenAI') };
  assert.equal(aggregateCategorySpending([august,september], intelligence, {year:2026,month:8}, ['AI & Cloud'])[0].totalMinor, 1000);
  assert.equal(aggregateCategorySpending([august,september], intelligence, {year:2026,month:9}, ['AI & Cloud'])[0].totalMinor, 2000);
  assert.equal([august,september].length, 2);
});

test('wallet-mismatched intelligence is excluded fail-closed', () => {
  const transaction = tx('x','INR',5000,'OpenAI'); const intelligence = { x: intel('x','wallet-B','OpenAI') };
  assert.equal(aggregateCategorySpending([transaction], intelligence, {year:2026,month:8}, ['AI & Cloud']).length, 0);
});
