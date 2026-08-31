import { useEffect } from 'react';
import { useServerStore } from '@/stores/serverStore';
import { useGuardianStore } from '@/stores/guardianStore';
import { useUiStore } from '@/stores/uiStore';

export default function GuardianSync() {
  const session = useServerStore((state) => state.session);
  const demoMode = useServerStore((state) => state.demoMode);
  const transactions = useServerStore((state) => state.transactions);
  const syncTransactions = useGuardianStore((state) => state.syncTransactions);
  const guardianResearchEnabled = useUiStore((state) => state.guardianResearchEnabled);
  const merchantIntelligenceEnabled = useUiStore((state) => state.privacy.merchantIntelligenceEnabled);

  useEffect(() => {
    const rows = transactions.data;
    const walletId = session?.walletId || rows?.[0]?.walletId || '';
    if (!merchantIntelligenceEnabled || !walletId || !rows || !['success', 'empty'].includes(transactions.status)) return;
    if (rows.some((tx) => tx.walletId !== walletId)) return;
    void syncTransactions(walletId, rows, demoMode, guardianResearchEnabled);
  }, [session?.walletId, transactions.data, transactions.status, demoMode, guardianResearchEnabled, merchantIntelligenceEnabled, syncTransactions]);
  return null;
}
