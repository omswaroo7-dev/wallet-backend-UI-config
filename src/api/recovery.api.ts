import { z } from 'zod';
import { apiClient, type ApiClient } from '@/api/client';
import { parseApiPayload } from '@/api/validation';
import { mandateListSchema, recoverySnapshotSchema, wrongTransferCaseSchema, type Mandate, type RecoverySnapshot, type WrongTransferCase } from '@/api/recovery.types';

const transactionIdInput = z.string().min(1).max(256);
const wrongTransferInput = z.object({ transactionId: transactionIdInput, note: z.string().max(1000).optional() });

export class RecoveryApi {
  constructor(private readonly client: ApiClient = apiClient) {}
  async getTransactionRecovery(transactionId: string, signal?: AbortSignal): Promise<RecoverySnapshot> {
    const safeId = transactionIdInput.parse(transactionId);
    return parseApiPayload(recoverySnapshotSchema, await this.client.request(`/v1/transactions/${encodeURIComponent(safeId)}/recovery`, { signal, retry: 'safe-once' }), 'transaction recovery');
  }
  async reportWrongTransfer(input: unknown, signal?: AbortSignal): Promise<WrongTransferCase> {
    const body = wrongTransferInput.parse(input);
    return parseApiPayload(wrongTransferCaseSchema, await this.client.request('/v1/wrong-transfer-cases', { method: 'POST', body, signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }), 'wrong transfer case');
  }
  async listMandates(signal?: AbortSignal): Promise<Mandate[]> {
    return parseApiPayload(mandateListSchema, await this.client.request('/v1/mandates', { signal, retry: 'safe-once' }), 'mandates');
  }
  async pauseMandate(id: string, signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/mandates/${encodeURIComponent(id)}/pause`, { method: 'POST', signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
  async resumeMandate(id: string, signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/mandates/${encodeURIComponent(id)}/resume`, { method: 'POST', signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
  async cancelMandate(id: string, signal?: AbortSignal): Promise<void> { await this.client.request(`/v1/mandates/${encodeURIComponent(id)}/cancel`, { method: 'POST', signal, idempotencyKey: `walletop_${crypto.randomUUID()}` }); }
}

export const recoveryApi = new RecoveryApi();
