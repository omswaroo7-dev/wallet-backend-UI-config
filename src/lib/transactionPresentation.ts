import type { WalletTransaction, WalletTransactionType } from '@/api/types';

const incomingTypes = new Set<WalletTransactionType>(['payment_received', 'starter_credit', 'refund', 'deposit']);
const outgoingTypes = new Set<WalletTransactionType>(['payment_sent', 'withdrawal']);

export function transactionDirection(transaction: WalletTransaction): 'incoming' | 'outgoing' | 'neutral' {
  if (incomingTypes.has(transaction.type)) return 'incoming';
  if (outgoingTypes.has(transaction.type)) return 'outgoing';
  return 'neutral';
}

export function transactionSignedMinor(transaction: WalletTransaction): number {
  const amount = Math.abs(transaction.amountMinor);
  const direction = transactionDirection(transaction);
  return direction === 'outgoing' ? -amount : direction === 'incoming' ? amount : transaction.amountMinor;
}

export function transactionTitle(transaction: WalletTransaction): string {
  return transaction.counterpartyDisplayName || transaction.description || transaction.type.replaceAll('_', ' ');
}

export function transactionCategory(transaction: WalletTransaction): string {
  return transaction.category || transaction.type.replaceAll('_', ' ');
}

export function formatTransactionDate(iso: string): { date: string; time: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { date: 'Unknown', time: '' };
  return {
    date: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
    time: date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
  };
}

export function isOutgoingTransaction(transaction: WalletTransaction): boolean { return transactionDirection(transaction) === 'outgoing'; }
