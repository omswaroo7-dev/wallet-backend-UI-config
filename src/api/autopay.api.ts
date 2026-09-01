import { apiClient, type ApiClient } from '@/api/client';
import { parseApiPayload, parseClientInput } from '@/api/validation';
import { autopayAuthorizationRequestSchema, autopayAuthorizationSchema, autopayManualPaymentInputSchema, autopayOccurrenceResultSchema, type AutoPayAuthorizationRequest, type AutoPayAuthorization, type AutoPayOccurrenceResult } from '@/api/autopay.types';

export class AutoPayApi {
  constructor(private readonly client: ApiClient = apiClient) {}
  async createAuthorization(input: AutoPayAuthorizationRequest, signal?: AbortSignal): Promise<AutoPayAuthorization> {
    const valid = parseClientInput(autopayAuthorizationRequestSchema, input, 'AutoPay authorization');
    return parseApiPayload(autopayAuthorizationSchema, await this.client.request('/v1/autopay/authorizations', { method:'POST', body:valid, signal, retry:'none' }), 'AutoPay authorization');
  }
  async updateAuthorization(id: string, input: AutoPayAuthorizationRequest, signal?: AbortSignal): Promise<AutoPayAuthorization> {
    const valid = parseClientInput(autopayAuthorizationRequestSchema, input, 'AutoPay authorization update');
    return parseApiPayload(autopayAuthorizationSchema, await this.client.request(`/v1/autopay/authorizations/${encodeURIComponent(id)}`, { method:'PUT', body:valid, signal, retry:'none' }), 'AutoPay authorization update');
  }
  async pauseAuthorization(id: string, signal?: AbortSignal): Promise<AutoPayAuthorization> { return parseApiPayload(autopayAuthorizationSchema, await this.client.request(`/v1/autopay/authorizations/${encodeURIComponent(id)}/pause`, { method:'POST', signal, retry:'none' }), 'AutoPay pause'); }
  async resumeAuthorization(id: string, signal?: AbortSignal): Promise<AutoPayAuthorization> { return parseApiPayload(autopayAuthorizationSchema, await this.client.request(`/v1/autopay/authorizations/${encodeURIComponent(id)}/resume`, { method:'POST', signal, retry:'none' }), 'AutoPay resume'); }
  async revokeAuthorization(id: string, signal?: AbortSignal): Promise<{ revoked: boolean; status: string }> { return this.client.request(`/v1/autopay/authorizations/${encodeURIComponent(id)}`, { method:'DELETE', signal, retry:'none' }); }
  async payNow(ruleId: string, idempotencyKey: string, signal?: AbortSignal): Promise<AutoPayOccurrenceResult> {
    const valid = parseClientInput(autopayManualPaymentInputSchema, { ruleId, idempotencyKey }, 'AutoPay manual payment');
    return parseApiPayload(autopayOccurrenceResultSchema, await this.client.request(`/v1/autopay/rules/${encodeURIComponent(valid.ruleId)}/pay-now`, { method:'POST', idempotencyKey: valid.idempotencyKey, signal, retry:'none' }), 'AutoPay manual payment');
  }
}
export const autopayApi = new AutoPayApi();
