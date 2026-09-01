import { apiClient, type ApiClient } from '@/api/client';
import { walletSummarySchema, transferLimitSchema, type WalletSummary, type TransferLimit } from '@/api/types';
import { parseApiPayload } from '@/api/validation';

export class WalletApi {
  constructor(private readonly client: ApiClient = apiClient) {}
  async getWallet(signal?: AbortSignal): Promise<WalletSummary> {
    return parseApiPayload(walletSummarySchema, await this.client.request<unknown>('/v1/wallet', { signal, retry: 'safe-once' }), 'wallet summary');
  }
  async getTransferLimits(signal?: AbortSignal): Promise<TransferLimit> {
    return parseApiPayload(transferLimitSchema, await this.client.request<unknown>('/v1/wallet/limits', { signal, retry: 'safe-once' }), 'wallet transfer limit');
  }
}

export const walletApi = new WalletApi();
