import type { BankAccount, Goal, PaymentCard, SecuritySession, UserProfile, WalletSummary, WalletTransaction } from '@/api/types';

export interface DemoSnapshot {
  user: UserProfile;
  wallet: WalletSummary;
  transactions: WalletTransaction[];
  cards: PaymentCard[];
  banks: BankAccount[];
  goals: Goal[];
  sessions: SecuritySession[];
}

const walletId = 'demo-wallet-001';
const accountId = 'demo-account-001';
const userId = 'demo-user-001';

export const demoSnapshot: DemoSnapshot = {
  user: {
    userId,
    accountId,
    walletId,
    name: 'Alex Thompson',
    legalName: 'Alex Thompson',
    email: 'alex.demo@example.com',
    mobile: '+1 ••• ••• 0148',
    address: 'Demo address · not a real account',
    avatarUrl: '',
    plan: 'DEMO / PREVIEW',
    timezone: 'America/Los_Angeles',
    verification: { emailVerified: true, phoneVerified: true },
  },
  wallet: {
    walletId,
    currency: 'USD',
    availableBalanceMinor: 1_245_000,
    pendingBalanceMinor: 0,
    totalWealthMinor: 14_285_000,
    projectedCashFlowMinor: 425_000,
    dailySpendLimitMinor: 200_000,
    dailySpentMinor: 158_750,
    starterCredit: { amountMinor: 1_000, currency: 'USD', status: 'eligible' },
    supportedTransferCurrencies: ['USD'],
    transferLimits: [{ currency: 'USD', perTransactionMinor: 250_000, dailyMinor: 500_000, monthlyMinor: 2_000_000 }],
    restrictions: [],
    updatedAt: '2026-08-28T12:00:00.000Z',
  },
  transactions: [
    { id: 'demo-tx-acme', walletId, type: 'payment_received', status: 'completed', amountMinor: 845_000, currency: 'USD', createdAt: '2026-08-28T08:48:00.000Z', completedAt: '2026-08-28T08:48:02.000Z', description: 'Demo dividend', counterpartyDisplayName: 'Acme Corp Dividend', category: 'Investment Income', reference: 'DEMO-DIV-001' },
    { id: 'demo-tx-delta', walletId, type: 'payment_sent', status: 'completed', amountMinor: 124_500, currency: 'USD', createdAt: '2026-08-27T12:50:00.000Z', completedAt: '2026-08-27T12:50:04.000Z', description: 'Demo travel payment', counterpartyDisplayName: 'Delta Airlines', category: 'Travel', reference: 'DEMO-TRV-002' },
    { id: 'demo-tx-nobu', walletId, type: 'payment_sent', status: 'completed', amountMinor: 34_250, currency: 'USD', createdAt: '2026-08-26T15:12:00.000Z', completedAt: '2026-08-26T15:12:03.000Z', description: 'Demo dining payment', counterpartyDisplayName: 'Nobu Downtown', category: 'Dining', reference: 'DEMO-DIN-003' },
    { id: 'demo-tx-payroll', walletId, type: 'deposit', status: 'completed', amountMinor: 620_000, currency: 'USD', createdAt: '2026-08-25T03:30:00.000Z', completedAt: '2026-08-25T03:30:01.000Z', description: 'Demo payroll', counterpartyDisplayName: 'Payroll Deposit', category: 'Income', reference: 'DEMO-PAY-004' },
    { id: 'demo-tx-utilities', walletId, type: 'payment_sent', status: 'pending', amountMinor: 18_622, currency: 'USD', createdAt: '2026-08-24T01:44:00.000Z', description: 'Demo utility payment', counterpartyDisplayName: 'Northstar Utilities', category: 'Utilities', reference: 'DEMO-UTL-005' },
  ],
  cards: [
    { id: 'demo-card-visa', accountId, brand: 'VISA', type: 'Credit', last4: '4242', expiryMonth: 12, expiryYear: 2028, preferred: true, label: 'VISA Credit · DEMO', status: 'active' },
    { id: 'demo-card-mastercard', accountId, brand: 'Mastercard', type: 'Debit', last4: '8819', expiryMonth: 8, expiryYear: 2029, preferred: false, label: 'Mastercard Debit · DEMO', status: 'active' },
  ],
  banks: [
    { id: 'demo-bank-checking', accountId, name: 'Demo Checking', type: 'Checking', last4: '9012', status: 'verified' },
    { id: 'demo-bank-savings', accountId, name: 'Demo Savings', type: 'Savings', last4: '2831', status: 'verified' },
  ],
  goals: [
    { id: 'demo-goal-japan', walletId, name: 'Japan Trip', targetAmountMinor: 800_000, savedAmountMinor: 520_000, currency: 'USD', category: 'TRAVEL', icon: 'plane', automationEnabled: true, automationLabel: 'Demo round-up', status: 'on_track' },
    { id: 'demo-goal-emergency', walletId, name: 'Emergency Fund', targetAmountMinor: 1_500_000, savedAmountMinor: 1_135_000, currency: 'USD', category: 'SAFETY NET', icon: 'shield', automationEnabled: true, automationLabel: 'Demo round-up', status: 'on_track' },
    { id: 'demo-goal-studio', walletId, name: 'New Studio', targetAmountMinor: 1_200_000, savedAmountMinor: 345_000, currency: 'USD', category: 'CUSTOM', icon: 'building', automationEnabled: false, automationLabel: 'Demo round-up', status: 'behind' },
  ],
  sessions: [
    { id: 'demo-session-current', userId, accountId, device: 'Demo browser', location: 'Preview only', lastActiveAt: '2026-08-28T12:00:00.000Z', current: true },
  ],
};

export const demoRecipientContacts = [
  { id: 'demo-contact-1', name: 'Sarah J. · DEMO', handle: '@demo_sarah', initials: 'S' },
  { id: 'demo-contact-2', name: 'Michael T. · DEMO', handle: '@demo_michael', initials: 'M' },
  { id: 'demo-contact-3', name: 'David W. · DEMO', handle: '@demo_david', initials: 'D' },
  { id: 'demo-contact-4', name: 'Lena R. · DEMO', handle: '@demo_lena', initials: 'L' },
] as const;
