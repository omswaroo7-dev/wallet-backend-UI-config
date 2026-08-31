import { z } from 'zod';
import { currencyCodeSchema } from '@/api/types';

export const subscriptionAuthorizationSchema = z.object({
  id: z.string().min(1).max(256), merchantName: z.string().min(1).max(200),
  amountMinor: z.number().int().nonnegative().safe().optional(), currency: currencyCodeSchema.optional(),
  frequency: z.string().max(120).optional(), nextExpectedAt: z.string().datetime().optional(),
  preferredPaymentMethodId: z.string().max(256).optional(), preferredPaymentMethodLabel: z.string().max(200).optional(),
  lastPaymentAt: z.string().datetime().optional(), lastPaymentStatus: z.string().max(120).optional(),
  authorizationStatus: z.enum(['active', 'paused', 'cancelled', 'expired', 'unknown']),
  intelligenceSource: z.enum(['server_authorization','guardian_inference']).optional(), priceChangeMinor: z.number().int().safe().optional(),
  canDisable: z.boolean().default(false), canChangeSource: z.boolean().default(false), canPause: z.boolean().default(false), canResume: z.boolean().default(false), canCancel: z.boolean().default(false), canViewPayments: z.boolean().default(true),
});
export type SubscriptionAuthorization = z.infer<typeof subscriptionAuthorizationSchema>;
export const subscriptionAuthorizationListSchema = z.array(subscriptionAuthorizationSchema).max(1000);

export const reviewTimelineItemSchema = z.object({ at: z.string().datetime(), label: z.string().min(1).max(300), detail: z.string().max(1000).optional(), status: z.string().max(120).optional() });
export const caseEvidenceItemSchema = z.object({ id: z.string().min(1).max(256), label: z.string().min(1).max(300), status: z.enum(['ready','submitted','processing','rejected']).default('ready') });
export const fundsReviewCaseSchema = z.object({
  id: z.string().min(1).max(256), transactionId: z.string().max(256).optional(), status: z.string().min(1).max(120), reason: z.string().min(1).max(1000), reasonCategory: z.string().max(160).optional(),
  amountAffectedMinor: z.number().int().nonnegative().safe(), currency: currencyCodeSchema, startedAt: z.string().datetime(),
  evidenceRequested: z.array(z.string().min(1).max(300)).max(100).default([]), evidenceSubmitted: z.array(z.string().min(1).max(300)).max(100).default([]), evidenceItems: z.array(caseEvidenceItemSchema).max(100).default([]),
  nextExpectedStep: z.string().max(1000).optional(), expectedResolutionAt: z.string().datetime().optional(), escalationStatus: z.string().max(300).optional(), appealAvailable: z.boolean().optional(), canSubmitEvidence: z.boolean().default(false), canAppeal: z.boolean().default(false), timeline: z.array(reviewTimelineItemSchema).max(200).default([]),
});
export type FundsReviewCase = z.infer<typeof fundsReviewCaseSchema>;
export const fundsReviewCaseListSchema = z.array(fundsReviewCaseSchema).max(1000);

export const disputeCaseSchema = z.object({
  id: z.string().min(1).max(256), transactionId: z.string().max(256).optional(), perspective: z.enum(['buyer','seller']).optional(), status: z.string().min(1).max(120), reason: z.string().min(1).max(1000), claimReason: z.string().max(1000).optional(),
  amountMinor: z.number().int().nonnegative().safe(), currency: currencyCodeSchema, openedAt: z.string().datetime(),
  evidenceRequirements: z.array(z.string().min(1).max(300)).max(100).default([]), evidence: z.array(z.string().min(1).max(300)).max(100).default([]), evidenceItems: z.array(caseEvidenceItemSchema).max(100).default([]), otherPartyResponse: z.string().max(2000).optional(), merchantResponse: z.string().max(2000).optional(), deadlineAt: z.string().datetime().optional(),
  decision: z.string().max(1000).optional(), decisionReasoning: z.string().max(3000).optional(), refundStatus: z.string().max(300).optional(), appealStatus: z.string().max(300).optional(), appealDeadlineAt: z.string().datetime().optional(), canSubmitEvidence: z.boolean().default(false), canAppeal: z.boolean().default(false), humanReviewEscalation: z.string().max(500).optional(), timeline: z.array(reviewTimelineItemSchema).max(200).default([]),
});
export type DisputeCase = z.infer<typeof disputeCaseSchema>;
export const disputeCaseListSchema = z.array(disputeCaseSchema).max(1000);

export const paymentSourceLockSchema = z.object({
  merchantKey: z.string().min(1).max(256), merchantName: z.string().min(1).max(200), paymentSourceId: z.string().min(1).max(256), paymentSourceLabel: z.string().min(1).max(200), updatedAt: z.string().datetime(),
});
export type PaymentSourceLock = z.infer<typeof paymentSourceLockSchema>;
export const paymentSourceLockListSchema = z.array(paymentSourceLockSchema).max(1000);

export const paymentSourcePreferenceSchema = z.object({
  defaultPaymentSourceId: z.string().min(1).max(256).optional(), defaultPaymentSourceLabel: z.string().max(200).optional(),
  fallbackPaymentSourceId: z.string().min(1).max(256).optional(), fallbackPaymentSourceLabel: z.string().max(200).optional(),
  askEveryTime: z.boolean(), updatedAt: z.string().datetime(),
});
export type PaymentSourcePreference = z.infer<typeof paymentSourcePreferenceSchema>;
