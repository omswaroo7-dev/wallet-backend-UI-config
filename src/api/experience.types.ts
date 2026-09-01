import { z } from 'zod';
import { currencyCodeSchema } from '@/api/types';

const iso = z.string().datetime();
const id = z.string().min(1).max(256);
const label = z.string().min(1).max(300);
export const httpsUrlSchema = z.string().url().max(2048).refine((value) => value.startsWith('https://'), 'HTTPS URL required.');

export const supportCaseSchema = z.object({
  id, createdAt: iso, category: z.string().min(1).max(120), priority: z.enum(['low','normal','high','urgent']),
  status: z.enum(['open','awaiting_user','awaiting_support','resolved','closed']), lastResponseAt: iso.optional(),
  subject: z.string().min(1).max(300), messages: z.array(z.object({ id, at: iso, author: z.enum(['user','wallet_ai','support']), body: z.string().min(1).max(5000), attachmentNames: z.array(z.string().max(240)).max(20).default([]) })).max(500).default([]),
  transactionIds: z.array(id).max(50).default([]), escalationLevel: z.string().max(120).optional(), evidenceSummary: z.array(z.string().max(240)).max(100).default([]),
  humanEscalationAvailable: z.boolean().default(false), urgentEscalationAvailable: z.boolean().default(false),
});
export type SupportCase = z.infer<typeof supportCaseSchema>;
export const supportCaseListSchema = z.array(supportCaseSchema).max(1000);

export const merchantSubscriptionMetricsSchema = z.object({
  periodStart: iso, periodEnd: iso, currency: currencyCodeSchema,
  activeSubscribers: z.number().int().nonnegative(), mrrMinor: z.number().int().nonnegative().safe(), newSubscriptions: z.number().int().nonnegative(), cancellations: z.number().int().nonnegative(),
  churnRate: z.number().min(0).max(1), failedRenewals: z.number().int().nonnegative(), recoveredRenewals: z.number().int().nonnegative(), planUpgrades: z.number().int().nonnegative(), planDowngrades: z.number().int().nonnegative(),
});
export type MerchantSubscriptionMetrics = z.infer<typeof merchantSubscriptionMetricsSchema>;

export const apiCredentialSchema = z.object({ id, name: label, prefix: z.string().max(32), createdAt: iso, lastUsedAt: iso.optional(), status: z.enum(['active','revoked']), mode: z.enum(['sandbox','live']) });
export const webhookEndpointSchema = z.object({ id, url: httpsUrlSchema, mode: z.enum(['sandbox','live']), status: z.enum(['active','paused','failing']), eventFilters: z.array(z.string().max(120)).max(100), lastDeliveryAt: iso.optional() });
export const webhookDeliverySchema = z.object({ id, webhookId: id, eventType: z.string().max(120), createdAt: iso, status: z.enum(['delivered','failed','pending']), responseCode: z.number().int().min(100).max(599).optional(), attempt: z.number().int().min(1).max(50) });
export const apiRequestLogSchema = z.object({ id, at: iso, method: z.string().max(12), path: z.string().max(512), status: z.number().int().min(100).max(599), mode: z.enum(['sandbox','live']), requestId: z.string().max(256).optional() });
export type ApiCredential = z.infer<typeof apiCredentialSchema>;
export const apiCredentialCreatedSchema = z.object({ credential: apiCredentialSchema, oneTimeSecret: z.string().min(16).max(4096) });
export type ApiCredentialCreated = z.infer<typeof apiCredentialCreatedSchema>;
export type WebhookEndpoint = z.infer<typeof webhookEndpointSchema>;
export type WebhookDelivery = z.infer<typeof webhookDeliverySchema>;
export type ApiRequestLog = z.infer<typeof apiRequestLogSchema>;

export const paymentLinkSchema = z.object({
  id, publicLabel: label, description: z.string().max(500).optional(), amountMode: z.enum(['fixed','customer_defined']), amountMinor: z.number().int().nonnegative().safe().optional(), currency: currencyCodeSchema,
  expiresAt: iso.optional(), status: z.enum(['active','expired','disabled']), url: httpsUrlSchema, qrPayload: z.string().max(2048), qrImageDataUrl: z.string().max(300000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).optional(), recurringCapable: z.boolean().default(false),
  analytics: z.object({ views: z.number().int().nonnegative(), checkoutStarts: z.number().int().nonnegative(), completed: z.number().int().nonnegative(), abandoned: z.number().int().nonnegative(), conversionRate: z.number().min(0).max(1) }).optional(),
});
export type PaymentLink = z.infer<typeof paymentLinkSchema>;
export const paymentLinkListSchema = z.array(paymentLinkSchema).max(1000);

export const externalWalletNetworkSchema = z.object({ id, name: label, status: z.enum(['available','maintenance','unavailable']), supportedCurrencies: z.array(currencyCodeSchema).max(100), supportsRecipientResolution: z.boolean() });
export const externalTransferQuoteSchema = z.object({ quoteId: id, networkId: id, destinationDisplay: z.string().max(240), amountMinor: z.number().int().positive().safe(), sourceCurrency: currencyCodeSchema, destinationCurrency: currencyCodeSchema, feeMinor: z.number().int().nonnegative().safe(), recipientReceivesMinor: z.number().int().nonnegative().safe(), estimatedArrival: z.string().max(240), expiresAt: iso });
export type ExternalWalletNetwork = z.infer<typeof externalWalletNetworkSchema>;
export type ExternalTransferQuote = z.infer<typeof externalTransferQuoteSchema>;

export const bankLinkProviderSchema = z.object({ id, name: label, status: z.enum(['available','maintenance','unavailable']), authorizationMode: z.enum(['embedded','external_required']) });
export const bankLinkSessionSchema = z.object({ id, providerId: id, status: z.enum(['authenticate','verification_pending','verified','failed','relink_required']), authorizationMode: z.enum(['embedded','external_required']), nextStep: z.string().max(500).optional(), expiresAt: iso.optional() });
export type BankLinkProvider = z.infer<typeof bankLinkProviderSchema>;
export type BankLinkSession = z.infer<typeof bankLinkSessionSchema>;

export const authCapabilitySchema = z.object({ method: z.enum(['pin','windows_hello','fingerprint','face','passkey']), available: z.boolean(), reason: z.string().max(300).optional() });
export type AuthCapability = z.infer<typeof authCapabilitySchema>;

export const guestCheckoutPolicySchema = z.object({ enabled: z.boolean(), strongerVerificationMayBeRequired: z.boolean(), supportedMethods: z.array(z.enum(['card','bank','external_wallet'])).max(10), minimumIdentityFields: z.array(z.enum(['name','email','phone','billing_address'])).max(10) });
export const merchantBrandingSchema = z.object({ businessName: label, logoUrl: httpsUrlSchema.optional(), accent: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(), receiptDescription: z.string().max(300).optional(), thankYouMessage: z.string().max(300).optional() });
export type GuestCheckoutPolicy = z.infer<typeof guestCheckoutPolicySchema>;
export type MerchantBranding = z.infer<typeof merchantBrandingSchema>;

export const experienceSnapshotSchema = z.object({
  supportCases: supportCaseListSchema.default([]),
  merchantSubscriptionMetrics: merchantSubscriptionMetricsSchema.optional(),
  apiCredentials: z.array(apiCredentialSchema).max(500).default([]), webhooks: z.array(webhookEndpointSchema).max(500).default([]), webhookDeliveries: z.array(webhookDeliverySchema).max(2000).default([]), apiRequestLogs: z.array(apiRequestLogSchema).max(2000).default([]),
  paymentLinks: paymentLinkListSchema.default([]), externalWalletNetworks: z.array(externalWalletNetworkSchema).max(100).default([]), bankLinkProviders: z.array(bankLinkProviderSchema).max(100).default([]), authCapabilities: z.array(authCapabilitySchema).max(20).default([]),
  guestCheckoutPolicy: guestCheckoutPolicySchema.optional(), merchantBranding: merchantBrandingSchema.optional(),
});
export type ExperienceSnapshot = z.infer<typeof experienceSnapshotSchema>;
