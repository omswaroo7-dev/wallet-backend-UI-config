import { Gift, ShieldCheck } from 'lucide-react';
import type { StarterCredit } from '@/api/types';
import { useMoney } from '@/hooks/useMoney';

interface Props { starterCredit?: StarterCredit; demo?: boolean; }

const statusCopy: Record<StarterCredit['status'], string> = {
  not_eligible: 'Starter credit unavailable',
  eligible: 'Eligible for starter credit',
  pending: 'Starter credit pending',
  credited: 'Starter credit received',
  expired: 'Starter credit expired',
};

export default function StarterCreditStatusCard({ starterCredit, demo = false }: Props) {
  const { formatMinor } = useMoney();
  if (!starterCredit) return null;
  return <section className="starter-credit-status glass-surface" aria-label="Starter promotional credit status">
    <span><Gift size={18} /></span>
    <div><small>SERVER PROMOTIONAL STATUS{demo ? ' · DEMO' : ''}</small><strong>{statusCopy[starterCredit.status]}</strong><p>{formatMinor(starterCredit.amountMinor, starterCredit.currency)} · {starterCredit.status.replaceAll('_', ' ')}</p></div>
    <em><ShieldCheck size={14} /> Backend controlled</em>
  </section>;
}
