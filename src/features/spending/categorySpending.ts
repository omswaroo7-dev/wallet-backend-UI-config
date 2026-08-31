import type { WalletTransaction } from '../../api/types.ts';
import type { GuardianCategory, TransactionIntelligence } from '../../guardian/types.ts';
import { isOutgoingTransaction } from '../../lib/transactionPresentation.ts';

export interface CalendarPeriod { year: number; month: number; }
export interface CompanySpend {
  canonicalName: string; normalizedMerchant: string; amountMinor: number; transactionCount: number; percentage: number;
  confidence: 'low' | 'medium' | 'high'; about: string; possibleSubscription: 'Yes' | 'No' | 'Unknown'; transactionIds: string[];
}
export interface CurrencySpendGroup { currency: string; totalMinor: number; transactionCount: number; companies: CompanySpend[]; }

export function currentPeriod(now = new Date()): CalendarPeriod { return { year: now.getFullYear(), month: now.getMonth() + 1 }; }
export function previousPeriod(period: CalendarPeriod): CalendarPeriod { return period.month === 1 ? { year: period.year - 1, month: 12 } : { year: period.year, month: period.month - 1 }; }
export function periodLabel(period: CalendarPeriod): string { return new Date(period.year, period.month - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); }

export function transactionInPeriod(transaction: WalletTransaction, period: CalendarPeriod): boolean {
  const value = new Date(transaction.completedAt || transaction.createdAt);
  return !Number.isNaN(value.getTime()) && value.getFullYear() === period.year && value.getMonth() + 1 === period.month;
}

export function aggregateCategorySpending(
  transactions: WalletTransaction[], intelligence: Record<string, TransactionIntelligence>, period: CalendarPeriod,
  categories: GuardianCategory[],
): CurrencySpendGroup[] {
  const allowed = new Set(categories);
  const byCurrency = new Map<string, Map<string, { amountMinor: number; count: number; transactionIds: string[]; intel: TransactionIntelligence }>>();
  for (const tx of transactions) {
    if (tx.status !== 'completed' || !isOutgoingTransaction(tx) || !transactionInPeriod(tx, period)) continue;
    const intel = intelligence[tx.id];
    if (!intel || intel.walletId !== tx.walletId || !allowed.has(intel.merchant.primaryCategory)) continue;
    let merchants = byCurrency.get(tx.currency); if (!merchants) { merchants = new Map(); byCurrency.set(tx.currency, merchants); }
    const existing = merchants.get(intel.normalizedMerchant) || { amountMinor: 0, count: 0, transactionIds: [], intel };
    existing.amountMinor += Math.abs(tx.amountMinor); existing.count += 1; existing.transactionIds.push(tx.id); existing.intel = intel;
    merchants.set(intel.normalizedMerchant, existing);
  }
  return [...byCurrency.entries()].map(([currency, merchants]) => {
    const totalMinor = [...merchants.values()].reduce((sum, item) => sum + item.amountMinor, 0);
    const companies = [...merchants.entries()].map(([normalizedMerchant, item]): CompanySpend => ({
      canonicalName: item.intel.merchant.canonicalName,
      normalizedMerchant,
      amountMinor: item.amountMinor,
      transactionCount: item.count,
      percentage: totalMinor ? (item.amountMinor / totalMinor) * 100 : 0,
      confidence: item.intel.confidence,
      about: item.intel.merchant.description || item.intel.likelyPurpose || 'Guardian has no additional company description yet.',
      possibleSubscription: item.intel.subscription ? (item.intel.subscription.possible ? 'Yes' : 'No') : 'Unknown',
      transactionIds: item.transactionIds,
    })).sort((a, b) => b.amountMinor - a.amountMinor);
    return { currency, totalMinor, transactionCount: companies.reduce((sum, item) => sum + item.transactionCount, 0), companies };
  }).sort((a, b) => b.totalMinor - a.totalMinor);
}
