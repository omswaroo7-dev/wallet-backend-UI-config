import { WalletApiError } from '@/api/errors';
import { parseClientInput } from '@/api/validation';
import {
  currencyCodeSchema,
  paymentQuoteInputSchema,
  paymentRequestInputSchema,
  sendPaymentInputSchema,
  type CurrencyCode,
  type PaymentQuote,
  type PaymentQuoteInput,
  type PaymentRequestInput,
  type PaymentResult,
  type RecipientResolution,
  type SendPaymentInput,
} from '@/api/types';
import { runtimeConfig } from '@/config/runtime';
import { apiWalletService, type WalletService } from '@/services/backendServices';

export interface PaymentDraft {
  recipientId: string;
  amountMinor: number;
  currency: CurrencyCode;
  note?: string;
  paymentSourceId?: string;
  quoteId?: string;
}

export interface PaymentQuoteDraft {
  recipientId: string;
  amountMinor: number;
  currency: CurrencyCode;
  paymentSourceId?: string;
  transferOptionId?: string;
}

export function createClientOperationId(): string {
  return `walletop_${crypto.randomUUID()}`;
}

export class PaymentService {
  constructor(private readonly backend: WalletService = apiWalletService) {}

  async resolveRecipient(query: string, signal?: AbortSignal): Promise<RecipientResolution> {
    if (runtimeConfig.demoMode) throw new WalletApiError('DEMO_OPERATION_BLOCKED', 'Recipient resolution is disabled in demo mode.');
    return this.backend.resolveRecipient(query, signal);
  }

  async quote(draft: PaymentQuoteDraft, signal?: AbortSignal): Promise<PaymentQuote> {
    if (runtimeConfig.demoMode) throw new WalletApiError('DEMO_OPERATION_BLOCKED', 'Payment quotes are disabled in demo mode.');
    const input: PaymentQuoteInput = parseClientInput(paymentQuoteInputSchema, {
      ...draft, currency: currencyCodeSchema.parse(draft.currency),
    }, 'Payment quote intent');
    return this.backend.quotePayment(input, signal);
  }

  async send(draft: PaymentDraft, signal?: AbortSignal): Promise<PaymentResult> {
    if (runtimeConfig.demoMode) throw new WalletApiError('DEMO_OPERATION_BLOCKED', 'Payments are disabled in demo mode.');
    const input: SendPaymentInput = parseClientInput(sendPaymentInputSchema, {
      ...draft,
      currency: currencyCodeSchema.parse(draft.currency),
      idempotencyKey: createClientOperationId(),
    }, 'Payment intent');
    return this.backend.sendPayment(input, signal);
  }

  async request(draft: PaymentDraft, signal?: AbortSignal): Promise<PaymentResult> {
    if (runtimeConfig.demoMode) throw new WalletApiError('DEMO_OPERATION_BLOCKED', 'Payment requests are disabled in demo mode.');
    const input: PaymentRequestInput = parseClientInput(paymentRequestInputSchema, {
      ...draft,
      currency: currencyCodeSchema.parse(draft.currency),
      idempotencyKey: createClientOperationId(),
    }, 'Payment-request intent');
    return this.backend.createPaymentRequest(input, signal);
  }
}

export const paymentService = new PaymentService();
