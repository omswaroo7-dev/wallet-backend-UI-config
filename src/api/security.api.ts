import { z } from 'zod';
import { apiClient, type ApiClient } from '@/api/client';
import { parseApiPayload } from '@/api/validation';

const authorizationResponseSchema = z.object({ authorized: z.boolean(), expiresAt: z.string().datetime().optional() });
export type AuthorizationResponse = z.infer<typeof authorizationResponseSchema>;

export class SecurityApi {
  constructor(private readonly client: ApiClient = apiClient) {}

  async authorizeHighRiskAction(input: { actionId: string; purpose: 'payment' | 'autopay' | 'withdrawal' | 'investment' | 'sensitive_setting' | 'payment_method_removal'; secret: string }, signal?: AbortSignal): Promise<AuthorizationResponse> {
    if (!input.actionId || input.actionId.length > 256) throw new Error('Invalid authorization action identifier.');
    if (!input.secret || input.secret.length > 128) throw new Error('Invalid authorization secret.');
    return parseApiPayload(authorizationResponseSchema, await this.client.request('/v1/security/authorizations', {
      method: 'POST', body: { actionId: input.actionId, purpose: input.purpose, pin: input.secret }, signal, retry: 'none',
    }), 'authorization result');
  }
}

export const securityApi = new SecurityApi();
