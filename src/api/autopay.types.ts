import { z } from 'zod';
import { currencyCodeSchema, clientOperationIdSchema } from '@/api/types';

const frequencySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('weekly'), weekday: z.number().int().min(0).max(6) }),
  z.object({ kind: z.literal('monthly'), day: z.number().int().min(1).max(31), missingDayPolicy: z.enum(['last_day','skip']).default('last_day') }),
]);

export const autopayAuthorizationRequestSchema = z.object({
  walletId: z.string().min(1).max(256),
  recipientId: z.string().min(1).max(256),
  amountMinor: z.number().int().positive().safe(),
  currency: currencyCodeSchema,
  frequency: frequencySchema,
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  paymentTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  timezone: z.string().min(1).max(120),
  paymentSourceId: z.string().min(1).max(256).optional(),
  purpose: z.string().trim().min(1).max(160),
});
export type AutoPayAuthorizationRequest = z.infer<typeof autopayAuthorizationRequestSchema>;

export const autopayAuthorizationSchema = z.object({
  autopayAuthorizationId: z.string().min(16).max(512),
  status: z.enum(['active','pending','paused','revoked','expired']),
  recipientId: z.string().min(1).max(256),
  maximumAmountMinor: z.number().int().positive().safe(),
  currency: currencyCodeSchema,
  frequency: frequencySchema,
  startsAt: z.string().datetime().optional(),
  expiresAt: z.string().datetime().optional(),
  executionCredential: z.string().min(24).max(4096),
});
export type AutoPayAuthorization = z.infer<typeof autopayAuthorizationSchema>;

export const autopayOccurrenceResultSchema = z.object({
  occurrenceId: z.string().min(1).max(256),
  status: z.enum(['processing','completed','failed','unknown']),
  transactionId: z.string().min(1).max(256).optional(),
  failureReason: z.string().max(500).optional(),
});
export type AutoPayOccurrenceResult = z.infer<typeof autopayOccurrenceResultSchema>;

export const autopayManualPaymentInputSchema = z.object({ ruleId: z.string().min(1).max(256), idempotencyKey: clientOperationIdSchema });
