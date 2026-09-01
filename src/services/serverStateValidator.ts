import { WalletApiError } from '@/api/errors';
import type { AuthSession, BankAccount, Goal, PaymentCard, SecuritySession, UserProfile, WalletSummary, WalletTransaction } from '@/api/types';

export interface PartialServerSnapshot {
  user?: UserProfile;
  wallet?: WalletSummary;
  transactions?: WalletTransaction[];
  goals?: Goal[];
  cards?: PaymentCard[];
  banks?: BankAccount[];
  sessions?: SecuritySession[];
}

function mismatch(resource: string): never {
  throw new WalletApiError(
    'INVALID_RESPONSE',
    `WALLET rejected ${resource} data because its permanent identity did not match the active session.`,
  );
}

export function assertServerIdentityConsistency(session: AuthSession, snapshot: PartialServerSnapshot): void {
  const { user, wallet, transactions, goals, cards, banks, sessions } = snapshot;

  if (user) {
    if (user.userId !== session.userId || user.accountId !== session.accountId || user.walletId !== session.walletId) mismatch('account');
  }
  if (wallet && wallet.walletId !== session.walletId) mismatch('wallet');
  if (transactions?.some((transaction) => transaction.walletId !== session.walletId)) mismatch('transaction');
  if (goals?.some((goal) => goal.walletId !== session.walletId)) mismatch('Goal Vault');
  if (cards?.some((card) => card.accountId !== session.accountId)) mismatch('card');
  if (banks?.some((bank) => bank.accountId !== session.accountId)) mismatch('bank account');
  if (sessions?.some((deviceSession) => deviceSession.userId !== session.userId || deviceSession.accountId !== session.accountId)) mismatch('security session');
}

export function assertPaymentBelongsToSession(session: AuthSession | null, transactionWalletId: string): void {
  if (!session || transactionWalletId !== session.walletId) mismatch('payment');
}
