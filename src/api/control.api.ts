import { apiClient, type ApiClient } from '@/api/client';
import { parseApiPayload } from '@/api/validation';
import { disputeCaseListSchema, fundsReviewCaseListSchema, paymentSourceLockListSchema, paymentSourcePreferenceSchema, subscriptionAuthorizationListSchema, type DisputeCase, type FundsReviewCase, type PaymentSourceLock, type PaymentSourcePreference, type SubscriptionAuthorization } from '@/api/control.types';

export class ControlCenterApi {
  constructor(private readonly client: ApiClient = apiClient) {}
  async listSubscriptions(signal?: AbortSignal): Promise<SubscriptionAuthorization[]> { return parseApiPayload(subscriptionAuthorizationListSchema, await this.client.request('/v1/subscriptions', { signal }), 'subscriptions'); }
  async disableSubscription(id: string, signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/subscriptions/${encodeURIComponent(id)}/disable`, { method: 'POST', signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
  async pauseSubscription(id: string, signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/subscriptions/${encodeURIComponent(id)}/pause`, { method: 'POST', signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
  async resumeSubscription(id: string, signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/subscriptions/${encodeURIComponent(id)}/resume`, { method: 'POST', signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
  async cancelSubscription(id: string, signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/subscriptions/${encodeURIComponent(id)}/cancel`, { method: 'POST', signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
  async changeSubscriptionSource(id: string, paymentSourceId: string, signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/subscriptions/${encodeURIComponent(id)}/payment-source`, { method: 'PUT', body: { paymentSourceId }, signal }); }
  async listReviews(signal?: AbortSignal): Promise<FundsReviewCase[]> { return parseApiPayload(fundsReviewCaseListSchema, await this.client.request('/v1/reviews', { signal }), 'funds reviews'); }
  async listDisputes(signal?: AbortSignal): Promise<DisputeCase[]> { return parseApiPayload(disputeCaseListSchema, await this.client.request('/v1/disputes', { signal }), 'disputes'); }
  async submitReviewEvidence(id: string, evidenceIds: string[], signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/reviews/${encodeURIComponent(id)}/evidence`, { method: 'POST', body: { evidenceIds }, signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
  async appealReview(id: string, signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/reviews/${encodeURIComponent(id)}/appeal`, { method: 'POST', signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
  async submitDisputeEvidence(id: string, evidenceIds: string[], signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/disputes/${encodeURIComponent(id)}/evidence`, { method: 'POST', body: { evidenceIds }, signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
  async appealDispute(id: string, signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/disputes/${encodeURIComponent(id)}/appeal`, { method: 'POST', signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
  async getPaymentSourcePreference(signal?: AbortSignal): Promise<PaymentSourcePreference> { return parseApiPayload(paymentSourcePreferenceSchema, await this.client.request('/v1/payment-source-preferences', { signal }), 'payment source preference'); }
  async setPaymentSourcePreference(input: { defaultPaymentSourceId?: string; fallbackPaymentSourceId?: string; askEveryTime: boolean }, signal?: AbortSignal): Promise<void> { await this.client.request('/v1/payment-source-preferences', { method: 'PUT', body: input, signal }); }
  async listPaymentSourceLocks(signal?: AbortSignal): Promise<PaymentSourceLock[]> { return parseApiPayload(paymentSourceLockListSchema, await this.client.request('/v1/payment-source-locks', { signal }), 'payment source locks'); }
  async setPaymentSourceLock(merchantKey: string, paymentSourceId: string, signal?: AbortSignal): Promise<void> { await this.client.request('/v1/payment-source-locks', { method: 'PUT', body: { merchantKey, paymentSourceId }, signal }); }
}
export const controlCenterApi = new ControlCenterApi();
