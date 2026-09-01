import { apiClient, type ApiClient } from '@/api/client';
import { walletTransactionListSchema, walletTransactionSchema, type WalletTransaction } from '@/api/types';
import { parseApiPayload } from '@/api/validation';

export class TransactionsApi {
  constructor(private readonly client: ApiClient = apiClient) {}
  async list(signal?: AbortSignal): Promise<WalletTransaction[]> {
    return parseApiPayload(walletTransactionListSchema, await this.client.request<unknown>('/v1/wallet/transactions', { signal, retry: 'safe-once' }), 'transaction list');
  }
  async getById(id: string, signal?: AbortSignal): Promise<WalletTransaction> {
    return parseApiPayload(walletTransactionSchema, await this.client.request<unknown>(`/v1/wallet/transactions/${encodeURIComponent(id)}`, { signal, retry: 'safe-once' }), 'transaction');
  }
}

export const transactionsApi = new TransactionsApi();
