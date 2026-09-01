import { apiClient, type ApiClient } from '@/api/client';
import { bankAccountListSchema, type BankAccount } from '@/api/types';
import { parseApiPayload } from '@/api/validation';

export class BanksApi {
  constructor(private readonly client: ApiClient = apiClient) {}
  async list(signal?: AbortSignal): Promise<BankAccount[]> {
    return parseApiPayload(bankAccountListSchema, await this.client.request<unknown>('/v1/banks', { signal, retry: 'safe-once' }), 'bank account list');
  }
}

export const banksApi = new BanksApi();
