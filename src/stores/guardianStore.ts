import { create } from 'zustand';
import type { WalletTransaction } from '@/api/types';
import { guardianClient, GuardianClientError } from '@/guardian/client';
import type { GuardianAiAnswer, GuardianMonitorSummary, MoneyMapCategory, TransactionIntelligence } from '@/guardian/types';
import { guardianRuntime } from '@/config/guardianRuntime';

type GuardianStatus = 'not_configured' | 'connecting' | 'ready' | 'degraded' | 'offline';
interface GuardianState {
  status: GuardianStatus; message: string; walletId: string; monitor: GuardianMonitorSummary | null; timeline: TransactionIntelligence[]; moneyMap: MoneyMapCategory[];
  intelligence: Record<string, TransactionIntelligence>; syncing: boolean; lastFingerprint: string;
  syncTransactions(walletId: string, transactions: WalletTransaction[], demoMode: boolean, allowPublicResearch: boolean): Promise<void>;
  refresh(walletId?: string): Promise<void>;
  loadTransaction(transactionId: string): Promise<TransactionIntelligence | null>;
  ask(walletId: string, prompt: string): Promise<GuardianAiAnswer | null>;
  clearLocalIntelligence(walletId?: string): Promise<boolean>;
}

const fingerprint = (walletId: string, transactions: WalletTransaction[]) => `${walletId}:${transactions.map((tx) => `${tx.id}:${tx.status}:${tx.amountMinor}:${tx.createdAt}`).join('|')}`;
const messageFor = (error: unknown) => error instanceof GuardianClientError ? error.message : error instanceof Error ? error.message : 'Guardian is unavailable.';

export const useGuardianStore = create<GuardianState>((set, get) => ({
  status: guardianRuntime.configured ? 'connecting' : 'not_configured',
  message: guardianRuntime.configured ? 'Connecting to local Guardian…' : guardianRuntime.issue || 'Guardian local runtime is not connected.',
  walletId: '', monitor: null, timeline: [], moneyMap: [], intelligence: {}, syncing: false, lastFingerprint: '',

  async syncTransactions(walletId, transactions, demoMode, allowPublicResearch) {
    if (!guardianRuntime.configured || !walletId || get().syncing) return;
    const nextFingerprint = fingerprint(walletId, transactions);
    if (nextFingerprint === get().lastFingerprint) return;
    const walletChanged = Boolean(get().walletId && get().walletId !== walletId);
    set({ syncing: true, status: 'connecting', message: 'Guardian is analyzing server-loaded transactions…', walletId, ...(walletChanged ? { monitor: null, timeline: [], moneyMap: [], intelligence: {}, lastFingerprint: '' } : {}) });
    try {
      await guardianClient.health();
      const result = await guardianClient.ingest(transactions, !demoMode && allowPublicResearch);
      const nextIntel = walletChanged ? {} : { ...get().intelligence };
      for (const item of result.intelligence) if (item.walletId === walletId) nextIntel[item.transactionId] = item;
      set({ intelligence: nextIntel, lastFingerprint: nextFingerprint, status: 'ready', message: demoMode ? 'Guardian ready · DEMO fixtures isolated from production' : 'Guardian ready · local intelligence only' });
      await get().refresh(walletId);
    } catch (error) {
      set({ status: error instanceof GuardianClientError && error.code === 'NOT_CONFIGURED' ? 'not_configured' : 'offline', message: messageFor(error) });
    } finally { set({ syncing: false }); }
  },

  async refresh(walletId = get().walletId) {
    if (!guardianRuntime.configured || !walletId) return;
    try {
      const [monitor, timeline, moneyMap] = await Promise.all([guardianClient.monitor(walletId), guardianClient.timeline(walletId), guardianClient.moneyMap(walletId)]);
      const intelligence = { ...get().intelligence };
      for (const item of timeline) if (item.walletId === walletId) intelligence[item.transactionId] = item;
      set({ walletId, monitor, timeline, moneyMap, intelligence, status: 'ready', message: 'Guardian ready · local intelligence only' });
    } catch (error) { set({ status: 'degraded', message: messageFor(error) }); }
  },

  async loadTransaction(transactionId) {
    const currentWalletId = get().walletId;
    if (!currentWalletId) return null;
    const cached = get().intelligence[transactionId];
    if (cached?.walletId === currentWalletId) return cached;
    if (!guardianRuntime.configured) return null;
    try {
      const result = await guardianClient.transaction(currentWalletId, transactionId);
      if ('unavailable' in result) return null;
      if (result.walletId !== currentWalletId) return null;
      set((state) => ({ intelligence: { ...state.intelligence, [transactionId]: result } }));
      return result;
    } catch { return null; }
  },

  async ask(walletId, prompt) {
    if (!guardianRuntime.configured || !walletId) return null;
    try { return await guardianClient.query(walletId, prompt); } catch (error) { set({ status: 'degraded', message: messageFor(error) }); return null; }
  },
  async clearLocalIntelligence(walletId = get().walletId) {
    if (!guardianRuntime.configured || !walletId) return false;
    try { await guardianClient.clearLocalIntelligence(walletId); set({ monitor: null, timeline: [], moneyMap: [], intelligence: {}, lastFingerprint: '', message: 'Guardian local intelligence cleared.' }); return true; } catch (error) { set({ status: 'degraded', message: messageFor(error) }); return false; }
  },
}));
