export type GuardianCategory = 'AI & Cloud' | 'Cloud Infrastructure' | 'Software' | 'Developer Tools' | 'Productivity' | 'Shopping' | 'Food & Dining' | 'Transportation' | 'Travel' | 'Entertainment' | 'Gaming' | 'Education' | 'Healthcare' | 'Financial Services' | 'Telecommunications' | 'Utilities' | 'Housing' | 'Government' | 'Professional Services' | 'Subscriptions' | 'Other' | 'Uncategorized';
export type GuardianConfidence = 'low' | 'medium' | 'high';

export interface GuardianSource { url: string; label: string; kind: string; fetchedAt: string; }
export interface MerchantIntelligence {
  normalizedMerchant: string; canonicalName: string; website?: string; description?: string; industry?: string;
  primaryCategory: GuardianCategory; secondaryCategory?: GuardianCategory; tags: string[]; likelyTransactionType?: string;
  confidence: GuardianConfidence; sources: GuardianSource[]; researchedAt?: string; expiresAt?: string;
}
export interface SubscriptionSignal { possible: boolean; confidence: GuardianConfidence; cadenceDays?: number; nextExpectedAt?: string; previousAmountMinor?: number; latestAmountMinor?: number; priceChangeMinor?: number; evidence: string[]; }
export interface DuplicateSignal { possible: boolean; matchedTransactionId?: string; timeDeltaMinutes?: number; amountDeltaMinor?: number; }
export interface UnusualSignal { unusual: boolean; score: number; reasons: string[]; }
export interface TransactionIntelligence {
  transactionId: string; walletId: string; normalizedMerchant: string; merchant: MerchantIntelligence; likelyPurpose: string; confidence: GuardianConfidence;
  subscription: SubscriptionSignal; duplicate: DuplicateSignal; unusual: UnusualSignal; analyzedAt: string;
}
export interface GuardianMonitorSummary {
  transactionsAnalyzed: number; companiesUnderstood: number; aiCloudSpendMinorByCurrency: Record<string, number>;
  possibleSubscriptions: number; newMerchants: number; unusualTransactions: number; researchQueue: number; guardianStatus: 'ready' | 'degraded' | 'offline';
}
export interface MoneyMapMerchant { canonicalName: string; normalizedMerchant: string; amountMinorByCurrency: Record<string, number>; transactionCount: number; }
export interface MoneyMapCategory { category: GuardianCategory; amountMinorByCurrency: Record<string, number>; transactionCount: number; merchants: MoneyMapMerchant[]; }
export interface GuardianAiAnswer { answer: string; cards: Array<{ label: string; value: string; tone?: 'positive' | 'warning' | 'negative' }>; transactionIds: string[]; merchantKeys: string[]; disclaimer: string; }
