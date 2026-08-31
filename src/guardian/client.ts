import { guardianRuntime } from '@/config/guardianRuntime';
import type { WalletTransaction } from '@/api/types';
import type { GuardianAiAnswer, GuardianMonitorSummary, MoneyMapCategory, TransactionIntelligence } from '@/guardian/types';
import { desktopBridge } from '@/platform/desktopBridge';

export class GuardianClientError extends Error {
  constructor(message: string, readonly code: 'NOT_CONFIGURED' | 'OFFLINE' | 'UNAUTHORIZED' | 'INVALID_RESPONSE' | 'REQUEST_FAILED') { super(message); this.name = 'GuardianClientError'; }
}

async function webRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!guardianRuntime.configured) throw new GuardianClientError(guardianRuntime.issue || 'Guardian is not running with WALLET.', 'NOT_CONFIGURED');
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(`${guardianRuntime.baseUrl}${path}`, {
      ...init, signal: controller.signal, credentials: 'omit', cache: 'no-store',
      headers: { 'content-type': 'application/json', 'x-wallet-guardian-token': guardianRuntime.token, ...(init.headers || {}) },
    });
    if (response.status === 401 || response.status === 403) throw new GuardianClientError('Guardian rejected the local client authorization.', 'UNAUTHORIZED');
    if (!response.ok) throw new GuardianClientError(`Guardian request failed (${response.status}).`, 'REQUEST_FAILED');
    const type = response.headers.get('content-type') || '';
    if (!type.includes('application/json')) throw new GuardianClientError('Guardian returned a non-JSON response.', 'INVALID_RESPONSE');
    return await response.json() as T;
  } catch (error) {
    if (error instanceof GuardianClientError) throw error;
    throw new GuardianClientError(error instanceof Error ? error.message : 'Guardian is unavailable.', 'OFFLINE');
  } finally { window.clearTimeout(timeout); }
}

async function desktopRequest<T>(run: () => Promise<T>): Promise<T> {
  try { return await run(); }
  catch (error) { throw new GuardianClientError(error instanceof Error ? error.message : 'Guardian desktop bridge is unavailable.', 'OFFLINE'); }
}

export const guardianClient = {
  health: () => desktopBridge() ? desktopRequest(() => desktopBridge()!.guardian.health()) : webRequest<{ status: string; version: string; authority: string; bind: string }>('/health'),
  ingest: (transactions: WalletTransaction[], allowResearch: boolean) => desktopBridge() ? desktopRequest(() => desktopBridge()!.guardian.ingest(transactions, allowResearch)) : webRequest<{ analyzed: number; intelligence: TransactionIntelligence[] }>('/v1/transactions/ingest', { method: 'POST', body: JSON.stringify({ transactions, allowResearch }) }),
  monitor: (walletId: string) => desktopBridge() ? desktopRequest(() => desktopBridge()!.guardian.monitor(walletId)) : webRequest<GuardianMonitorSummary>(`/v1/monitor?walletId=${encodeURIComponent(walletId)}`),
  timeline: (walletId: string, limit = 30) => desktopBridge() ? desktopRequest(() => desktopBridge()!.guardian.timeline(walletId, limit)) : webRequest<TransactionIntelligence[]>(`/v1/timeline?walletId=${encodeURIComponent(walletId)}&limit=${Math.max(1, Math.min(100, limit))}`),
  moneyMap: (walletId: string) => desktopBridge() ? desktopRequest(() => desktopBridge()!.guardian.moneyMap(walletId)) : webRequest<MoneyMapCategory[]>(`/v1/money-map?walletId=${encodeURIComponent(walletId)}`),
  transaction: (walletId: string, transactionId: string) => desktopBridge() ? desktopRequest(() => desktopBridge()!.guardian.transaction(walletId, transactionId)) : webRequest<TransactionIntelligence | { unavailable: true }>(`/v1/transactions/${encodeURIComponent(transactionId)}/intelligence?walletId=${encodeURIComponent(walletId)}`),
  query: (walletId: string, prompt: string) => desktopBridge() ? desktopRequest(() => desktopBridge()!.guardian.query(walletId, prompt)) : webRequest<GuardianAiAnswer>('/v1/ai/query', { method: 'POST', body: JSON.stringify({ walletId, prompt }) }),
  clearLocalIntelligence: (walletId: string) => desktopBridge() ? desktopRequest(() => desktopBridge()!.guardian.clearLocalIntelligence(walletId)) : webRequest<{ cleared: boolean }>(`/v1/privacy/wallet-intelligence?walletId=${encodeURIComponent(walletId)}`, { method: 'DELETE' }),
};
