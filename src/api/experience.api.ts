import { apiClient, type ApiClient } from '@/api/client';
import { parseApiPayload } from '@/api/validation';
import { apiCredentialCreatedSchema, bankLinkSessionSchema, experienceSnapshotSchema, externalTransferQuoteSchema, httpsUrlSchema, merchantBrandingSchema, paymentLinkSchema, supportCaseSchema, webhookEndpointSchema, type ApiCredentialCreated, type BankLinkSession, type ExperienceSnapshot, type ExternalTransferQuote, type MerchantBranding, type PaymentLink, type SupportCase, type WebhookEndpoint } from '@/api/experience.types';
import { currencyCodeSchema } from '@/api/types';
import { z } from 'zod';

const externalQuoteInput = z.object({ networkId: z.string().min(1).max(256), destination: z.string().min(1).max(320), amountMinor: z.number().int().positive().safe(), currency: currencyCodeSchema });
const bankLinkInput = z.object({ providerId: z.string().min(1).max(256) });
const supportTicketInput = z.object({ subject: z.string().min(3).max(300), category: z.string().min(1).max(120), priority: z.enum(['low','normal','high','urgent']), message: z.string().min(1).max(5000), transactionId: z.string().min(1).max(256).optional() });
const paymentLinkInput = z.object({ publicLabel: z.string().min(1).max(300), description: z.string().max(500).optional(), amountMode: z.enum(['fixed','customer_defined']), amountMinor: z.number().int().nonnegative().safe().optional(), currency: currencyCodeSchema, expiresAt: z.string().datetime().optional() }).superRefine((value, ctx) => { if (value.amountMode === 'fixed' && !(typeof value.amountMinor === 'number' && value.amountMinor > 0)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['amountMinor'], message: 'Fixed links require a positive amount.' }); });
const apiCredentialCreateInput = z.object({ name: z.string().min(1).max(300), mode: z.enum(['sandbox','live']) });
const webhookCreateInput = z.object({ url: httpsUrlSchema, mode: z.enum(['sandbox','live']), eventFilters: z.array(z.string().min(1).max(120)).max(100) });
const merchantBrandingInput = z.object({ businessName: z.string().min(1).max(300), logoUrl: httpsUrlSchema.optional(), accent: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(), receiptDescription: z.string().max(300).optional(), thankYouMessage: z.string().max(300).optional() });

export class ExperienceApi {
  constructor(private readonly client: ApiClient = apiClient) {}
  async snapshot(signal?: AbortSignal): Promise<ExperienceSnapshot> { return parseApiPayload(experienceSnapshotSchema, await this.client.request('/v1/experience-center', { signal, retry: 'safe-once' }), 'experience center'); }
  async createSupportCase(input: unknown, signal?: AbortSignal): Promise<SupportCase> { const body = supportTicketInput.parse(input); return parseApiPayload(supportCaseSchema, await this.client.request('/v1/support/cases', { method: 'POST', body, signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }), 'support case'); }
  async escalateSupportCase(id: string, urgent = false, signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/support/cases/${encodeURIComponent(id)}/escalate`, { method: 'POST', body: { urgent }, signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
  async updateMerchantBranding(input: unknown, signal?: AbortSignal): Promise<MerchantBranding> { const body = merchantBrandingInput.parse(input); return parseApiPayload(merchantBrandingSchema, await this.client.request('/v1/merchant/branding', { method: 'PUT', body, signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }), 'merchant branding'); }
  async createPaymentLink(input: unknown, signal?: AbortSignal): Promise<PaymentLink> { const body = paymentLinkInput.parse(input); return parseApiPayload(paymentLinkSchema, await this.client.request('/v1/payment-links', { method: 'POST', body, signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }), 'payment link'); }
  async createApiCredential(input: unknown, signal?: AbortSignal): Promise<ApiCredentialCreated> { const body = apiCredentialCreateInput.parse(input); return parseApiPayload(apiCredentialCreatedSchema, await this.client.request('/v1/developer/api-credentials', { method: 'POST', body, signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }), 'API credential'); }
  async revokeApiCredential(id: string, signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/developer/api-credentials/${encodeURIComponent(id)}/revoke`, { method: 'POST', signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
  async createWebhook(input: unknown, signal?: AbortSignal): Promise<WebhookEndpoint> { const body = webhookCreateInput.parse(input); return parseApiPayload(webhookEndpointSchema, await this.client.request('/v1/developer/webhooks', { method: 'POST', body, signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }), 'webhook endpoint'); }
  async quoteExternalTransfer(input: unknown, signal?: AbortSignal): Promise<ExternalTransferQuote> { const body = externalQuoteInput.parse(input); return parseApiPayload(externalTransferQuoteSchema, await this.client.request('/v1/external-wallet-transfers/quote', { method: 'POST', body, signal }), 'external wallet quote'); }
  async startBankLink(input: unknown, signal?: AbortSignal): Promise<BankLinkSession> { const body = bankLinkInput.parse(input); return parseApiPayload(bankLinkSessionSchema, await this.client.request('/v1/banks/link-sessions', { method: 'POST', body, signal }), 'bank link session'); }
  async retryWebhook(deliveryId: string, signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/developer/webhook-deliveries/${encodeURIComponent(deliveryId)}/retry`, { method: 'POST', signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
  async requestDataExport(signal?: AbortSignal): Promise<void> { await this.client.request('/v1/privacy/export', { method: 'POST', signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
}

export const experienceApi = new ExperienceApi();
