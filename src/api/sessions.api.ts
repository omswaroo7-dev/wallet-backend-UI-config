import { apiClient, type ApiClient } from '@/api/client';
import { securitySessionListSchema, type SecuritySession } from '@/api/types';
import { parseApiPayload } from '@/api/validation';

export class SessionsApi {
  constructor(private readonly client: ApiClient = apiClient) {}
  async list(signal?: AbortSignal): Promise<SecuritySession[]> {
    return parseApiPayload(securitySessionListSchema, await this.client.request<unknown>('/v1/sessions', { signal, retry: 'safe-once' }), 'security session list');
  }
  async revoke(sessionId: string, signal?: AbortSignal): Promise<void> {
    await this.client.request<unknown>(`/v1/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE', signal });
  }
}

export const sessionsApi = new SessionsApi();
