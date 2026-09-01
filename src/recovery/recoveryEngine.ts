import type { WalletTransaction } from '@/api/types';
import type { AuthoritativeTransactionState, RefundRecord, ReferenceIds } from '@/api/recovery.types';

export type AttentionKind = 'payment_pending' | 'payment_failed' | 'refund_pending' | 'review' | 'dispute_deadline' | 'possible_duplicate' | 'verification_required';
export interface AttentionItem { id: string; transactionId: string; walletId: string; kind: AttentionKind; title: string; detail: string; severity: 'info' | 'attention' | 'critical'; createdAt: string; }
export interface DuplicateRisk { possible: boolean; previousTransactionId?: string; minutesApart?: number; reason?: string; }
export interface RecipientTrust { previousSuccessfulPayments: number; firstSeenAt?: string; lastPaymentAt?: string; minAmountMinor?: number; maxAmountMinor?: number; largeDeviation: boolean; }

const finalStatuses = new Set(['completed','failed','cancelled','reversed','refunded']);
const uncertainStatuses = new Set(['submitted','processing','pending','bank_pending','recipient_pending','reversal_pending','refund_pending','unknown']);

export function isFinalStatus(status: string): boolean { return finalStatuses.has(status); }
export function isUncertainStatus(status: string): boolean { return uncertainStatuses.has(status); }

export function elapsedLabel(from: string, nowMs = Date.now()): string {
  const start = Date.parse(from); if (!Number.isFinite(start)) return 'Unknown elapsed time';
  const seconds = Math.max(0, Math.floor((nowMs - start) / 1000));
  if (seconds < 60) return `${seconds} sec`;
  const minutes = Math.floor(seconds / 60); if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60); if (hours < 48) return `${hours} hr ${minutes % 60} min`;
  const days = Math.floor(hours / 24); return `${days} day${days === 1 ? '' : 's'}`;
}

function sameCounterparty(a: WalletTransaction, b: WalletTransaction): boolean {
  if (a.recipientId && b.recipientId) return a.recipientId === b.recipientId;
  const aa = (a.counterpartyDisplayName || a.merchantDescriptor || '').trim().toLowerCase();
  const bb = (b.counterpartyDisplayName || b.merchantDescriptor || '').trim().toLowerCase();
  return Boolean(aa && bb && aa === bb);
}

export function detectDuplicateRisk(current: WalletTransaction, transactions: WalletTransaction[], windowMinutes = 10): DuplicateRisk {
  if (current.type !== 'payment_sent') return { possible: false };
  const currentTime = Date.parse(current.createdAt); if (!Number.isFinite(currentTime)) return { possible: false };
  const match = transactions
    .filter((candidate) => candidate.id !== current.id && candidate.walletId === current.walletId && candidate.type === 'payment_sent' && candidate.currency === current.currency && Math.abs(candidate.amountMinor - current.amountMinor) <= 1 && sameCounterparty(current, candidate))
    .map((candidate) => ({ candidate, minutes: Math.abs(currentTime - Date.parse(candidate.createdAt)) / 60000 }))
    .filter((entry) => Number.isFinite(entry.minutes) && entry.minutes <= windowMinutes)
    .sort((a, b) => a.minutes - b.minutes)[0];
  if (!match) return { possible: false };
  return { possible: true, previousTransactionId: match.candidate.id, minutesApart: Math.max(0, Math.round(match.minutes)), reason: `A similar payment to the same recipient exists ${Math.max(0, Math.round(match.minutes))} minute${Math.round(match.minutes) === 1 ? '' : 's'} away.` };
}


export function detectPreflightDuplicateRisk(walletId: string | undefined, recipientId: string | undefined, amountMinor: number, currency: string, transactions: WalletTransaction[], nowMs = Date.now(), windowMinutes = 10): DuplicateRisk {
  if (!walletId || !recipientId || !Number.isSafeInteger(amountMinor) || amountMinor <= 0 || !currency) return { possible: false };
  const match = transactions
    .filter((candidate) => candidate.walletId === walletId && candidate.type === 'payment_sent' && candidate.recipientId === recipientId && candidate.currency === currency && Math.abs(Math.abs(candidate.amountMinor) - amountMinor) <= 1)
    .map((candidate) => ({ candidate, minutes: Math.abs(nowMs - Date.parse(candidate.createdAt)) / 60000 }))
    .filter((entry) => Number.isFinite(entry.minutes) && entry.minutes <= windowMinutes)
    .sort((a, b) => a.minutes - b.minutes)[0];
  if (!match) return { possible: false };
  return { possible: true, previousTransactionId: match.candidate.id, minutesApart: Math.max(0, Math.round(match.minutes)), reason: `A similar payment to this recipient exists ${Math.max(0, Math.round(match.minutes))} minute${Math.round(match.minutes) === 1 ? '' : 's'} away with status ${match.candidate.status}.` };
}
export function recipientTrustFor(recipientId: string | undefined, currentAmountMinor: number, currency: string, transactions: WalletTransaction[], walletId?: string): RecipientTrust {
  if (!recipientId) return { previousSuccessfulPayments: 0, largeDeviation: false };
  const history = transactions.filter((tx) => (!walletId || tx.walletId === walletId) && tx.recipientId === recipientId && tx.type === 'payment_sent' && tx.status === 'completed' && tx.currency === currency).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const amounts = history.map((tx) => Math.abs(tx.amountMinor));
  const min = amounts.length ? Math.min(...amounts) : undefined; const max = amounts.length ? Math.max(...amounts) : undefined;
  return { previousSuccessfulPayments: history.length, firstSeenAt: history[0]?.createdAt, lastPaymentAt: history.at(-1)?.createdAt, minAmountMinor: min, maxAmountMinor: max, largeDeviation: max !== undefined && history.length >= 2 && currentAmountMinor >= Math.max(max * 3, max + 10_000) };
}

export function safeRetryMessage(transaction: WalletTransaction, state: AuthoritativeTransactionState | null, duplicate: DuplicateRisk): { block: boolean; title: string; message: string } {
  const status = state?.status || transaction.status;
  if (duplicate.possible) return { block: true, title: 'Possible duplicate payment', message: `${duplicate.reason} Check the previous transaction before sending again.` };
  if (state?.retryRisk === 'blocked') return { block: true, title: 'Retry blocked by WALLET service', message: 'The authoritative service says this transaction should not be retried yet.' };
  if (state?.retryRisk === 'status_uncertain' || isUncertainStatus(status)) return { block: true, title: 'Payment status uncertain', message: 'This payment may still be processing. Sending again could result in a duplicate payment. Check status or wait before retrying.' };
  if (state && !state.retryAllowed) return { block: true, title: 'Retry not available', message: 'The authoritative service has not allowed a retry for this transaction.' };
  return { block: false, title: 'Retry can be prepared', message: 'WALLET can prepare a new payment, but the user must still review and authorize it.' };
}

const errorCopy: Record<string, string> = {
  UPI_PSP_TIMEOUT: 'The payment network did not respond in time.',
  BANK_NO_CONFIRMATION: 'WALLET did not receive confirmation from the bank.',
  RECIPIENT_BANK_PENDING: 'The receiving bank has not confirmed completion yet.',
  NETWORK_TIMEOUT: 'The payment network timed out before final confirmation.',
  RECIPIENT_UNAVAILABLE: 'The recipient destination could not accept this payment.',
};
export function translateFailure(code?: string, reason?: string): string {
  if (code && errorCopy[code]) return errorCopy[code];
  return reason?.trim() || 'The authoritative service did not provide a detailed failure explanation.';
}

export function collectReferences(transaction: WalletTransaction, state: AuthoritativeTransactionState | null, refund: RefundRecord | null): ReferenceIds {
  return { transactionId: transaction.id, providerTransactionId: state?.references.providerTransactionId, utr: state?.references.utr, rrn: state?.references.rrn, arn: refund?.references.arn || state?.references.arn, refundId: refund?.refundId || state?.references.refundId, caseId: state?.references.caseId || transaction.dispute?.caseId || transaction.review?.reviewId };
}

export function deriveAttentionItems(transactions: WalletTransaction[]): AttentionItem[] {
  const out: AttentionItem[] = [];
  for (const tx of transactions) {
    const status = tx.recovery?.status || tx.status;
    if (isUncertainStatus(status)) out.push({ id: `pending:${tx.id}`, transactionId: tx.id, walletId: tx.walletId, kind: status === 'refund_pending' ? 'refund_pending' : 'payment_pending', title: status === 'refund_pending' ? 'Refund still pending' : 'Payment needs status attention', detail: `${tx.counterpartyDisplayName || tx.description || 'Transaction'} · ${status.replaceAll('_',' ')}`, severity: 'attention', createdAt: tx.recovery?.updatedAt || tx.createdAt });
    if (tx.refund && !['not_requested','received'].includes(tx.refund.status) && status !== 'refund_pending') out.push({ id: `refund:${tx.id}:${tx.refund.refundId}`, transactionId: tx.id, walletId: tx.walletId, kind: 'refund_pending', title: 'Refund still pending', detail: `${tx.counterpartyDisplayName || tx.description || 'Transaction'} · ${tx.refund.status.replaceAll('_',' ')}`, severity: tx.refund.status === 'investigation_required' || tx.refund.status === 'failed' ? 'critical' : 'attention', createdAt: tx.refund.updatedAt });
    if (status === 'failed') out.push({ id: `failed:${tx.id}`, transactionId: tx.id, walletId: tx.walletId, kind: 'payment_failed', title: 'Payment failed', detail: translateFailure(tx.recovery?.failureCode, tx.recovery?.failureReason), severity: 'attention', createdAt: tx.recovery?.updatedAt || tx.createdAt });
    if (tx.review && !['resolved','released'].includes(tx.review.status)) out.push({ id: `review:${tx.id}`, transactionId: tx.id, walletId: tx.walletId, kind: 'review', title: 'Review requires attention', detail: tx.review.nextExpectedStep || tx.review.reasonSummary, severity: tx.review.status === 'action_required' ? 'critical' : 'attention', createdAt: tx.review.startedAt });
    if (tx.dispute?.deadlineAt && Date.parse(tx.dispute.deadlineAt) > Date.now()) out.push({ id: `dispute:${tx.id}`, transactionId: tx.id, walletId: tx.walletId, kind: 'dispute_deadline', title: 'Dispute deadline approaching', detail: `Deadline ${new Date(tx.dispute.deadlineAt).toLocaleString()}`, severity: 'attention', createdAt: tx.dispute.openedAt });
  }
  return out.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
