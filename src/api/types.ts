import { z } from 'zod';
import { authoritativeTransactionStateSchema, refundRecordSchema } from '@/api/recovery.types';

export const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/);
export type CurrencyCode = z.infer<typeof currencyCodeSchema>;

export const moneySchema = z.object({
  amountMinor: z.number().int().safe(),
  currency: currencyCodeSchema,
});
export type Money = z.infer<typeof moneySchema>;

export const starterCreditStatusSchema = z.enum(['not_eligible', 'eligible', 'pending', 'credited', 'expired']);
export type StarterCreditStatus = z.infer<typeof starterCreditStatusSchema>;

export const starterCreditSchema = z.object({
  amountMinor: z.number().int().nonnegative().safe(),
  currency: currencyCodeSchema,
  status: starterCreditStatusSchema,
  creditedAt: z.string().datetime().optional(),
});
export type StarterCredit = z.infer<typeof starterCreditSchema>;

export const authSessionSchema = z.object({
  userId: z.string().min(1).max(256),
  accountId: z.string().min(1).max(256),
  walletId: z.string().min(1).max(256),
  accessToken: z.string().min(1).max(8192).optional(),
  expiresAt: z.string().datetime().optional(),
});
export type AuthSession = z.infer<typeof authSessionSchema>;

export const verificationStateSchema = z.object({
  emailVerified: z.boolean(),
  phoneVerified: z.boolean(),
});
export type VerificationState = z.infer<typeof verificationStateSchema>;

export const userProfileSchema = z.object({
  userId: z.string().min(1).max(256),
  accountId: z.string().min(1).max(256),
  walletId: z.string().min(1).max(256),
  name: z.string().min(1).max(160),
  legalName: z.string().min(1).max(200).optional(),
  email: z.string().email().max(320).optional(),
  mobile: z.string().max(64).optional(),
  address: z.string().max(500).optional(),
  avatarUrl: z.string().url().or(z.literal('')).optional(),
  plan: z.string().max(120).optional(),
  timezone: z.string().max(120).optional(),
  verification: verificationStateSchema.optional(),
});
export type UserProfile = z.infer<typeof userProfileSchema>;

export const userProfileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  legalName: z.string().trim().min(1).max(200).optional(),
  email: z.string().trim().email().max(320).optional(),
  mobile: z.string().trim().max(64).optional(),
  address: z.string().trim().max(500).optional(),
  avatarUrl: z.string().url().or(z.literal('')).optional(),
  timezone: z.string().trim().max(120).optional(),
}).refine((input) => Object.keys(input).length > 0, { message: 'At least one profile field must be updated.' });
export type UserProfileUpdate = z.infer<typeof userProfileUpdateSchema>;

export const transferLimitSchema = z.object({
  currency: currencyCodeSchema,
  perTransactionMinor: z.number().int().nonnegative().safe().optional(),
  dailyMinor: z.number().int().nonnegative().safe().optional(),
  monthlyMinor: z.number().int().nonnegative().safe().optional(),
});
export type TransferLimit = z.infer<typeof transferLimitSchema>;

export const walletSummarySchema = z.object({
  walletId: z.string().min(1).max(256),
  currency: currencyCodeSchema,
  availableBalanceMinor: z.number().int().safe(),
  pendingBalanceMinor: z.number().int().safe(),
  totalWealthMinor: z.number().int().safe().optional(),
  projectedCashFlowMinor: z.number().int().safe().optional(),
  dailySpendLimitMinor: z.number().int().nonnegative().safe().optional(),
  dailySpentMinor: z.number().int().nonnegative().safe().optional(),
  starterCredit: starterCreditSchema.optional(),
  supportedTransferCurrencies: z.array(currencyCodeSchema).min(1).max(256).optional(),
  transferLimits: z.array(transferLimitSchema).max(256).optional(),
  restrictions: z.array(z.string().min(1).max(200)).max(100).optional(),
  updatedAt: z.string().datetime(),
});
export type WalletSummary = z.infer<typeof walletSummarySchema>;

export const walletTransactionTypeSchema = z.enum([
  'payment_sent',
  'payment_received',
  'starter_credit',
  'refund',
  'reversal',
  'deposit',
  'withdrawal',
]);
export type WalletTransactionType = z.infer<typeof walletTransactionTypeSchema>;

export const walletTransactionStatusSchema = z.enum(['submitted','processing','pending','bank_pending','recipient_pending','completed','failed','reversal_pending','reversed','refund_pending','refunded','cancelled','unknown']);
export type WalletTransactionStatus = z.infer<typeof walletTransactionStatusSchema>;

export const walletTransactionSchema = z.object({
  id: z.string().min(1).max(256),
  walletId: z.string().min(1).max(256),
  type: walletTransactionTypeSchema,
  status: walletTransactionStatusSchema,
  amountMinor: z.number().int().safe(),
  currency: currencyCodeSchema,
  createdAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
  recipientId: z.string().min(1).max(256).optional(),
  paymentAddress: z.string().max(320).optional(),
  description: z.string().max(500).optional(),
  counterpartyDisplayName: z.string().max(200).optional(),
  category: z.string().max(120).optional(),
  reference: z.string().max(256).optional(),
  merchantDescriptor: z.string().max(300).optional(),
  recovery: authoritativeTransactionStateSchema.optional(),
  refund: refundRecordSchema.optional(),
  paymentBreakdown: z.object({
    amountMinor: z.number().int().safe(),
    feeMinor: z.number().int().nonnegative().safe(),
    recipientReceivesMinor: z.number().int().safe(),
    totalChargedMinor: z.number().int().safe(),
    currency: currencyCodeSchema,
    sourceCurrency: currencyCodeSchema.optional(),
    destinationCurrency: currencyCodeSchema.optional(),
    exchangeRate: z.number().positive().finite().optional(),
    conversionSpreadBps: z.number().int().nonnegative().max(10000).optional(),
    paymentSourceId: z.string().min(1).max(256).optional(),
    paymentSourceLabel: z.string().min(1).max(200).optional(),
  }).optional(),
  review: z.object({
    reviewId: z.string().min(1).max(256),
    status: z.enum(['pending', 'reviewing', 'action_required', 'resolved', 'released', 'restricted']),
    reasonSummary: z.string().min(1).max(1000),
    amountAffectedMinor: z.number().int().nonnegative().safe().optional(),
    currency: currencyCodeSchema.optional(),
    startedAt: z.string().datetime(),
    requestedEvidence: z.array(z.string().min(1).max(300)).max(50).optional(),
    submittedEvidence: z.array(z.string().min(1).max(300)).max(50).optional(),
    nextExpectedStep: z.string().max(1000).optional(),
    escalationStatus: z.string().max(300).optional(),
  }).optional(),
  dispute: z.object({
    caseId: z.string().min(1).max(256),
    status: z.string().min(1).max(120),
    reason: z.string().min(1).max(500),
    openedAt: z.string().datetime(),
    deadlineAt: z.string().datetime().optional(),
    refundStatus: z.string().max(200).optional(),
    appealStatus: z.string().max(200).optional(),
  }).optional(),
});
export type WalletTransaction = z.infer<typeof walletTransactionSchema>;

export const paymentCardSchema = z.object({
  id: z.string().min(1).max(256),
  accountId: z.string().min(1).max(256),
  brand: z.string().min(1).max(80),
  type: z.string().min(1).max(80),
  last4: z.string().regex(/^\d{4}$/),
  expiryMonth: z.number().int().min(1).max(12).optional(),
  expiryYear: z.number().int().min(2000).max(2200).optional(),
  preferred: z.boolean().default(false),
  label: z.string().min(1).max(160),
  status: z.enum(['active', 'disabled', 'expired', 'pending_verification']).optional(),
});
export type PaymentCard = z.infer<typeof paymentCardSchema>;

export const bankAccountSchema = z.object({
  id: z.string().min(1).max(256),
  accountId: z.string().min(1).max(256),
  name: z.string().min(1).max(160),
  type: z.string().min(1).max(80),
  last4: z.string().regex(/^\d{4}$/),
  status: z.enum(['verified', 'pending', 'disconnected', 'restricted']),
});
export type BankAccount = z.infer<typeof bankAccountSchema>;

export const goalSchema = z.object({
  id: z.string().min(1).max(256),
  walletId: z.string().min(1).max(256),
  name: z.string().min(1).max(160),
  targetAmountMinor: z.number().int().positive().safe(),
  savedAmountMinor: z.number().int().nonnegative().safe(),
  currency: currencyCodeSchema,
  category: z.string().max(120).optional(),
  icon: z.string().max(80).optional(),
  automationEnabled: z.boolean().optional(),
  automationLabel: z.string().max(160).optional(),
  status: z.enum(['on_track', 'behind', 'paused', 'completed']).optional(),
  targetDate: z.string().datetime().optional(),
});
export type Goal = z.infer<typeof goalSchema>;

export const securitySessionSchema = z.object({
  id: z.string().min(1).max(256),
  userId: z.string().min(1).max(256),
  accountId: z.string().min(1).max(256),
  device: z.string().min(1).max(200),
  location: z.string().max(200).optional(),
  lastActiveAt: z.string().datetime().optional(),
  current: z.boolean(),
});
export type SecuritySession = z.infer<typeof securitySessionSchema>;

export const recipientResolutionSchema = z.object({
  recipientId: z.string().min(1).max(256),
  displayName: z.string().min(1).max(160),
  maskedIdentifier: z.string().max(200).optional(),
  previousPaymentCount: z.number().int().nonnegative().safe().optional(),
  relationship: z.enum(['new','known']).optional(),
  paymentAddress: z.string().max(320).optional(),
  verifiedName: z.string().max(200).optional(),
});
export type RecipientResolution = z.infer<typeof recipientResolutionSchema>;

export const clientOperationIdSchema = z.string().min(16).max(128).regex(/^[A-Za-z0-9_-]+$/);

export const sendPaymentInputSchema = z.object({
  recipientId: z.string().min(1).max(256),
  amountMinor: z.number().int().positive().safe(),
  currency: currencyCodeSchema,
  note: z.string().max(500).optional(),
  paymentSourceId: z.string().min(1).max(256).optional(),
  quoteId: z.string().min(1).max(256).optional(),
  idempotencyKey: clientOperationIdSchema,
});
export type SendPaymentInput = z.infer<typeof sendPaymentInputSchema>;

export const paymentRequestInputSchema = sendPaymentInputSchema;
export type PaymentRequestInput = z.infer<typeof paymentRequestInputSchema>;

export const paymentResultSchema = z.object({
  transaction: walletTransactionSchema,
});
export type PaymentResult = z.infer<typeof paymentResultSchema>;

export const walletTransactionListSchema = z.array(walletTransactionSchema);
export const paymentCardListSchema = z.array(paymentCardSchema);
export const bankAccountListSchema = z.array(bankAccountSchema);
export const goalListSchema = z.array(goalSchema);
export const securitySessionListSchema = z.array(securitySessionSchema);


export const paymentQuoteInputSchema = z.object({
  recipientId: z.string().min(1).max(256),
  amountMinor: z.number().int().positive().safe(),
  currency: currencyCodeSchema,
  paymentSourceId: z.string().min(1).max(256).optional(),
  transferOptionId: z.string().min(1).max(128).optional(),
});
export type PaymentQuoteInput = z.infer<typeof paymentQuoteInputSchema>;

export const paymentQuoteSchema = z.object({
  quoteId: z.string().min(1).max(256),
  recipientId: z.string().min(1).max(256),
  amountMinor: z.number().int().positive().safe(),
  currency: currencyCodeSchema,
  feeMinor: z.number().int().nonnegative().safe(),
  recipientReceivesMinor: z.number().int().safe(),
  totalChargedMinor: z.number().int().safe(),
  paymentSourceId: z.string().min(1).max(256).optional(),
  paymentSourceLabel: z.string().min(1).max(200).optional(),
  sourceCurrency: currencyCodeSchema.optional(),
  destinationCurrency: currencyCodeSchema.optional(),
  exchangeRate: z.number().positive().finite().optional(),
  conversionSpreadBps: z.number().int().nonnegative().max(10000).optional(),
  transferOptions: z.array(z.object({ id: z.string().min(1).max(128), kind: z.enum(['standard','instant']), label: z.string().min(1).max(120), feeMinor: z.number().int().nonnegative().safe(), feeCurrency: currencyCodeSchema, estimatedArrival: z.string().min(1).max(240), available: z.boolean(), unavailableReason: z.string().max(300).optional() })).max(10).optional(),
  selectedTransferOptionId: z.string().max(128).optional(),
  riskAction: z.object({ required: z.boolean(), reasonSummary: z.string().max(500).optional(), nextStep: z.string().max(500).optional() }).optional(),
  expiresAt: z.string().datetime(),
});
export type PaymentQuote = z.infer<typeof paymentQuoteSchema>;
