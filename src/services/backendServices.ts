import { userApi, type UserApi } from '@/api/user.api';
import { walletApi, type WalletApi } from '@/api/wallet.api';
import { transactionsApi, type TransactionsApi } from '@/api/transactions.api';
import { cardsApi, type CardsApi } from '@/api/cards.api';
import { banksApi, type BanksApi } from '@/api/banks.api';
import { goalsApi, type GoalsApi, type CreateGoalInput, type UpdateGoalInput } from '@/api/goals.api';
import { sessionsApi, type SessionsApi } from '@/api/sessions.api';
import { paymentsApi, type PaymentsApi } from '@/api/payments.api';
import type { BankAccount, Goal, PaymentCard, PaymentQuote, PaymentQuoteInput, PaymentRequestInput, PaymentResult, RecipientResolution, SecuritySession, SendPaymentInput, UserProfile, UserProfileUpdate, WalletSummary, WalletTransaction } from '@/api/types';

export interface WalletService {
  getUser(signal?: AbortSignal): Promise<UserProfile>;
  getWallet(signal?: AbortSignal): Promise<WalletSummary>;
  getTransactions(signal?: AbortSignal): Promise<WalletTransaction[]>;
  getCards(signal?: AbortSignal): Promise<PaymentCard[]>;
  getBanks(signal?: AbortSignal): Promise<BankAccount[]>;
  getGoals(signal?: AbortSignal): Promise<Goal[]>;
  getSessions(signal?: AbortSignal): Promise<SecuritySession[]>;
  resolveRecipient(query: string, signal?: AbortSignal): Promise<RecipientResolution>;
  quotePayment(input: PaymentQuoteInput, signal?: AbortSignal): Promise<PaymentQuote>;
  sendPayment(input: SendPaymentInput, signal?: AbortSignal): Promise<PaymentResult>;
  createPaymentRequest(input: PaymentRequestInput, signal?: AbortSignal): Promise<PaymentResult>;
  revokeSession(sessionId: string, signal?: AbortSignal): Promise<void>;
  updateUser(input: UserProfileUpdate, signal?: AbortSignal): Promise<UserProfile>;
  createGoal(input: CreateGoalInput, signal?: AbortSignal): Promise<Goal>;
  updateGoal(goalId: string, input: UpdateGoalInput, signal?: AbortSignal): Promise<Goal>;
}

export class ApiWalletService implements WalletService {
  constructor(
    private readonly users: UserApi = userApi,
    private readonly wallet: WalletApi = walletApi,
    private readonly transactions: TransactionsApi = transactionsApi,
    private readonly cards: CardsApi = cardsApi,
    private readonly banks: BanksApi = banksApi,
    private readonly goals: GoalsApi = goalsApi,
    private readonly sessions: SessionsApi = sessionsApi,
    private readonly payments: PaymentsApi = paymentsApi,
  ) {}

  getUser(signal?: AbortSignal) { return this.users.getMe(signal); }
  getWallet(signal?: AbortSignal) { return this.wallet.getWallet(signal); }
  getTransactions(signal?: AbortSignal) { return this.transactions.list(signal); }
  getCards(signal?: AbortSignal) { return this.cards.list(signal); }
  getBanks(signal?: AbortSignal) { return this.banks.list(signal); }
  getGoals(signal?: AbortSignal) { return this.goals.list(signal); }
  getSessions(signal?: AbortSignal) { return this.sessions.list(signal); }
  resolveRecipient(query: string, signal?: AbortSignal) { return this.payments.resolveRecipient(query, signal); }
  quotePayment(input: PaymentQuoteInput, signal?: AbortSignal) { return this.payments.quotePayment(input, signal); }
  sendPayment(input: SendPaymentInput, signal?: AbortSignal) { return this.payments.sendPayment(input, signal); }
  createPaymentRequest(input: PaymentRequestInput, signal?: AbortSignal) { return this.payments.createPaymentRequest(input, signal); }
  revokeSession(sessionId: string, signal?: AbortSignal) { return this.sessions.revoke(sessionId, signal); }
  updateUser(input: UserProfileUpdate, signal?: AbortSignal) { return this.users.updateMe(input, signal); }
  createGoal(input: CreateGoalInput, signal?: AbortSignal) { return this.goals.create(input, signal); }
  updateGoal(goalId: string, input: UpdateGoalInput, signal?: AbortSignal) { return this.goals.update(goalId, input, signal); }
}

export const apiWalletService = new ApiWalletService();
