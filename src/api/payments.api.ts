import { apiClient, type ApiClient } from '@/api/client';
import { WalletApiError } from '@/api/errors';
import {
  paymentQuoteInputSchema,
  paymentQuoteSchema,
  paymentRequestInputSchema,
  paymentResultSchema,
  recipientResolutionSchema,
  sendPaymentInputSchema,
  type PaymentQuote,
  type PaymentQuoteInput,
  type PaymentRequestInput,
  type PaymentResult,
  type RecipientResolution,
  type SendPaymentInput,
} from '@/api/types';
import { parseApiPayload, parseClientInput } from '@/api/validation';

export class PaymentsApi {
  constructor(private readonly client: ApiClient = apiClient) {}

  async resolveRecipient(query: string, signal?: AbortSignal): Promise<RecipientResolution> {
    const safeQuery = query.trim();
    if (!safeQuery || safeQuery.length > 320) {
      throw new WalletApiError('VALIDATION_ERROR', 'Recipient lookup must be between 1 and 320 characters.');
    }
    return parseApiPayload(
      recipientResolutionSchema,
      await this.client.request<unknown, { query: string }>('/v1/recipients/resolve', { method: 'POST', body: { query: safeQuery }, signal }),
      'recipient resolution',
    );
  }

  async quotePayment(input: PaymentQuoteInput, signal?: AbortSignal): Promise<PaymentQuote> {
    const valid = parseClientInput(paymentQuoteInputSchema, input, 'Payment quote intent');
    return parseApiPayload(paymentQuoteSchema, await this.client.request('/v1/payments/quote', {
      method: 'POST', body: valid, signal, retry: 'none',
    }), 'payment quote');
  }

  async sendPayment(input: SendPaymentInput, signal?: AbortSignal): Promise<PaymentResult> {
    const valid = parseClientInput(sendPaymentInputSchema, input, 'Payment intent');
    return parseApiPayload(paymentResultSchema, await this.client.request<unknown, Omit<SendPaymentInput, 'idempotencyKey'>>('/v1/payments', {
      method: 'POST',
      body: { recipientId: valid.recipientId, amountMinor: valid.amountMinor, currency: valid.currency, note: valid.note, paymentSourceId: valid.paymentSourceId, quoteId: valid.quoteId },
      idempotencyKey: valid.idempotencyKey,
      signal,
    }), 'payment result');
  }

  async createPaymentRequest(input: PaymentRequestInput, signal?: AbortSignal): Promise<PaymentResult> {
    const valid = parseClientInput(paymentRequestInputSchema, input, 'Payment-request intent');
    return parseApiPayload(paymentResultSchema, await this.client.request<unknown, Omit<PaymentRequestInput, 'idempotencyKey'>>('/v1/payment-requests', {
      method: 'POST',
      body: { recipientId: valid.recipientId, amountMinor: valid.amountMinor, currency: valid.currency, note: valid.note, paymentSourceId: valid.paymentSourceId, quoteId: valid.quoteId },
      idempotencyKey: valid.idempotencyKey,
      signal,
    }), 'payment-request result');
  }
}

export const paymentsApi = new PaymentsApi();
