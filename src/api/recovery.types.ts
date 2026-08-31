import { z } from 'zod';
const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/);

const id = z.string().min(1).max(256);
const iso = z.string().datetime();
const optionalRef = z.string().min(1).max(256).optional();

export const authoritativeTransactionStatusSchema = z.enum([
  'submitted', 'processing', 'pending', 'bank_pending', 'recipient_pending', 'completed', 'failed',
  'reversal_pending', 'reversed', 'refund_pending', 'refunded', 'cancelled', 'unknown',
]);
export type AuthoritativeTransactionStatus = z.infer<typeof authoritativeTransactionStatusSchema>;

export const referenceIdsSchema = z.object({
  transactionId: optionalRef, providerTransactionId: optionalRef, utr: optionalRef, rrn: optionalRef,
  arn: optionalRef, refundId: optionalRef, caseId: optionalRef,
});
export type ReferenceIds = z.infer<typeof referenceIdsSchema>;

export const authoritativeTransactionStateSchema = z.object({
  transactionId: id, walletId: id, status: authoritativeTransactionStatusSchema,
  networkStatus: z.string().min(1).max(160).optional(), createdAt: iso, updatedAt: iso,
  completedAt: iso.optional(), failureCode: z.string().max(160).optional(), failureReason: z.string().max(1000).optional(),
  moneyStatus: z.enum(['not_debited','debit_reported','credited','unknown']).optional(), references: referenceIdsSchema.default({}),
  expectedResolutionAt: iso.optional(), expectedResolutionLabel: z.string().max(300).optional(), nextExpectedState: z.string().max(300).optional(),
  userActionRequired: z.boolean().default(false), userAction: z.string().max(600).optional(),
  retryAllowed: z.boolean().default(false), retryRisk: z.enum(['none','possible_duplicate','status_uncertain','blocked']).default('blocked'),
  wrongTransferReportAllowed: z.boolean().default(false), escalationEligibleAt: iso.optional(), escalationLevel: z.string().max(160).optional(),
});
export type AuthoritativeTransactionState = z.infer<typeof authoritativeTransactionStateSchema>;

export const refundStateSchema = z.enum(['not_requested','requested','merchant_processed','network_processing','bank_processing','received','failed','investigation_required']);
export const refundRecordSchema = z.object({
  refundId: id, walletId: id, originalTransactionId: id, amountMinor: z.number().int().nonnegative().safe(), currency: currencyCodeSchema,
  status: refundStateSchema, requestedAt: iso.optional(), merchantProcessedAt: iso.optional(), processedAt: iso.optional(), creditedAt: iso.optional(), updatedAt: iso,
  merchantName: z.string().max(200).optional(), expectedResolutionAt: iso.optional(), expectedResolutionLabel: z.string().max(300).optional(), references: referenceIdsSchema.default({}),
});
export type RefundRecord = z.infer<typeof refundRecordSchema>;

export const escalationStepSchema = z.object({
  id, level: z.number().int().min(1).max(20), label: z.string().min(1).max(200), authority: z.string().min(1).max(240),
  status: z.enum(['available','waiting','completed','unavailable']), eligibleAt: iso.optional(), instructions: z.string().max(1200).optional(),
  requiredReferences: z.array(z.enum(['transactionId','providerTransactionId','utr','rrn','arn','refundId','caseId'])).max(20).default([]),
});
export type EscalationStep = z.infer<typeof escalationStepSchema>;

export const paymentHealthSchema = z.object({
  walletBackend: z.enum(['available','degraded','unavailable','unknown']), guardian: z.enum(['available','degraded','unavailable','unknown']),
  walletAi: z.enum(['available','degraded','unavailable','unknown']), paymentNetwork: z.enum(['available','degraded','unavailable','unknown']),
  linkedBanks: z.array(z.object({ id, label: z.string().max(200), status: z.enum(['available','degraded','unavailable','unknown']), updatedAt: iso.optional() })).max(100).default([]),
  updatedAt: iso,
});
export type PaymentHealth = z.infer<typeof paymentHealthSchema>;

export const recoverySnapshotSchema = z.object({
  transaction: authoritativeTransactionStateSchema, refund: refundRecordSchema.optional(), escalation: z.array(escalationStepSchema).max(20).default([]), health: paymentHealthSchema.optional(),
});
export type RecoverySnapshot = z.infer<typeof recoverySnapshotSchema>;

export const mandateSchema = z.object({
  id, walletId: id, merchantName: z.string().min(1).max(200), amountMinor: z.number().int().nonnegative().safe().optional(), limitMinor: z.number().int().nonnegative().safe().optional(), currency: currencyCodeSchema.optional(),
  frequency: z.string().max(120).optional(), nextDebitAt: iso.optional(), paymentSourceLabel: z.string().max(200).optional(), createdAt: iso.optional(), lastDebitAt: iso.optional(), lastDebitStatus: z.string().max(120).optional(),
  mandateStatus: z.enum(['active','paused','cancelled','expired','unknown']), serviceStatus: z.enum(['active','paused','cancelled','expired','unknown']).optional(),
  canPause: z.boolean().default(false), canResume: z.boolean().default(false), canCancel: z.boolean().default(false), canModify: z.boolean().default(false),
});
export type Mandate = z.infer<typeof mandateSchema>;
export const mandateListSchema = z.array(mandateSchema).max(1000);

export const wrongTransferCaseSchema = z.object({ id, transactionId: id, walletId: id, status: z.string().min(1).max(160), createdAt: iso, nextStep: z.string().max(1000).optional(), references: referenceIdsSchema.default({}) });
export type WrongTransferCase = z.infer<typeof wrongTransferCaseSchema>;
