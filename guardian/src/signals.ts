import type { DuplicateSignal, GuardianTransactionInput, SubscriptionSignal, UnusualSignal } from './types.ts';

const DAY = 86_400_000;

function daysBetween(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function detectSubscription(history: GuardianTransactionInput[]): SubscriptionSignal {
  const completed = history.filter((tx) => tx.status === 'completed').sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  if (completed.length < 3) return { possible: false, confidence: 'low', evidence: ['Fewer than three completed matching payments.'] };
  const intervals = completed.slice(1).map((tx, index) => daysBetween(tx.createdAt, completed[index].createdAt));
  const cadence = median(intervals);
  const cadenceFit = [7, 14, 28, 30, 31, 365].reduce((best, target) => Math.min(best, Math.abs(cadence - target)), Infinity);
  const amounts = completed.map((tx) => Math.abs(tx.amountMinor));
  const base = median(amounts) || 1;
  const maxDeviation = Math.max(...amounts.map((amount) => Math.abs(amount - base) / base));
  const possible = cadenceFit <= Math.max(2, cadence * 0.14) && maxDeviation <= 0.25;
  const latest = completed.at(-1)!;
  const previous = completed.at(-2)!;
  const nextExpectedAt = possible ? new Date(Date.parse(latest.createdAt) + cadence * DAY).toISOString() : undefined;
  return {
    possible,
    confidence: possible && completed.length >= 5 && maxDeviation < 0.1 ? 'high' : possible ? 'medium' : 'low',
    cadenceDays: possible ? Math.round(cadence) : undefined,
    nextExpectedAt,
    previousAmountMinor: Math.abs(previous.amountMinor),
    latestAmountMinor: Math.abs(latest.amountMinor),
    priceChangeMinor: possible ? Math.abs(latest.amountMinor) - Math.abs(previous.amountMinor) : undefined,
    evidence: possible ? [`${completed.length} matching completed payments`, `Typical interval about ${Math.round(cadence)} days`, `Amount variation ${Math.round(maxDeviation * 100)}%`] : ['Pattern is not regular enough to label as a possible subscription.'],
  };
}

export function detectDuplicate(current: GuardianTransactionInput, history: GuardianTransactionInput[]): DuplicateSignal {
  const currentTime = Date.parse(current.createdAt);
  for (const candidate of history) {
    if (candidate.id === current.id || candidate.currency !== current.currency) continue;
    const deltaMinutes = Math.abs(currentTime - Date.parse(candidate.createdAt)) / 60_000;
    const amountDelta = Math.abs(Math.abs(current.amountMinor) - Math.abs(candidate.amountMinor));
    if (deltaMinutes <= 120 && amountDelta <= Math.max(1, Math.round(Math.abs(current.amountMinor) * 0.01))) {
      return { possible: true, matchedTransactionId: candidate.id, timeDeltaMinutes: Math.round(deltaMinutes), amountDeltaMinor: amountDelta };
    }
  }
  return { possible: false };
}

export function detectUnusual(current: GuardianTransactionInput, merchantHistory: GuardianTransactionInput[], walletHistory: GuardianTransactionInput[]): UnusualSignal {
  const amount = Math.abs(current.amountMinor);
  const merchantAmounts = merchantHistory.filter((tx) => tx.id !== current.id && tx.currency === current.currency).map((tx) => Math.abs(tx.amountMinor));
  const walletAmounts = walletHistory.filter((tx) => tx.id !== current.id && tx.currency === current.currency && tx.status === 'completed').map((tx) => Math.abs(tx.amountMinor));
  const baseline = median(merchantAmounts.length >= 3 ? merchantAmounts : walletAmounts);
  const reasons: string[] = [];
  let score = 0;
  if (!merchantHistory.some((tx) => tx.id !== current.id)) { score += 32; reasons.push('First observed payment to this merchant.'); }
  if (baseline > 0 && amount >= baseline * 2.5 && amount - baseline >= 500) { score += 48; reasons.push('Amount is materially above the observed baseline.'); }
  const hour = new Date(current.createdAt).getHours();
  if (hour <= 4) { score += 12; reasons.push('Payment time is outside the usual daytime window.'); }
  return { unusual: score >= 48, score: Math.min(100, score), reasons };
}
