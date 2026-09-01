import { apiClient, type ApiClient } from '@/api/client';
import { paymentCardListSchema, type PaymentCard } from '@/api/types';
import { parseApiPayload } from '@/api/validation';

export class CardsApi {
  constructor(private readonly client: ApiClient = apiClient) {}
  async list(signal?: AbortSignal): Promise<PaymentCard[]> {
    return parseApiPayload(paymentCardListSchema, await this.client.request<unknown>('/v1/cards', { signal, retry: 'safe-once' }), 'payment card list');
  }
}

export const cardsApi = new CardsApi();
