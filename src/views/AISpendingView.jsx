import { useMemo, useState } from 'react';
import { BarChart3, BrainCircuit, CalendarDays, ChevronLeft, Cloud, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useServerStore } from '@/stores/serverStore';
import { useGuardianStore } from '@/stores/guardianStore';
import { useMoney } from '@/hooks/useMoney';
import { aggregateCategorySpending, currentPeriod, periodLabel, previousPeriod } from '@/features/spending/categorySpending';
import CategorySpendChart from '@/components/charts/CategorySpendChart.jsx';

export default function AISpendingView() {
  const navigate = useNavigate();
  const transactions = useServerStore((state) => state.transactions.data || []);
  const transactionStatus = useServerStore((state) => state.transactions.status);
  const intelligence = useGuardianStore((state) => state.intelligence);
  const guardianStatus = useGuardianStore((state) => state.status);
  const refresh = useGuardianStore((state) => state.refresh);
  const walletId = useGuardianStore((state) => state.walletId);
  const { formatMinorNative } = useMoney();
  const now = currentPeriod();
  const [mode, setMode] = useState('current');
  const [custom, setCustom] = useState(`${now.year}-${String(now.month).padStart(2, '0')}`);
  const [selected, setSelected] = useState(null);
  const period = useMemo(() => mode === 'previous' ? previousPeriod(now) : mode === 'custom' ? (() => { const [year, month] = custom.split('-').map(Number); return Number.isInteger(year) && month >= 1 && month <= 12 ? { year, month } : now; })() : now, [mode, custom, now.year, now.month]);
  const groups = useMemo(() => aggregateCategorySpending(transactions, intelligence, period, ['AI & Cloud', 'Cloud Infrastructure']), [transactions, intelligence, period.year, period.month]);
  const selectedCompany = useMemo(() => groups.flatMap((group) => group.companies.map((company) => ({ ...company, currency: group.currency }))).find((company) => company.normalizedMerchant === selected?.normalizedMerchant && company.currency === selected?.currency) || null, [groups, selected]);

  return <div className="ai-spending-page page-enter fintech-page">
    <header className="fintech-page-head"><div><button className="page-back-link" type="button" onClick={() => navigate('/guardian')}><ChevronLeft size={16} />Guardian</button><span className="fintech-eyebrow"><Cloud size={14} /> AI & CLOUD SPENDING</span><h1>{periodLabel(period)}</h1><p>Completed authoritative outgoing transactions only. Guardian determines company/category intelligence; currencies remain separate unless an authoritative conversion exists.</p></div><button type="button" onClick={() => void refresh(walletId)} disabled={!walletId}><RefreshCw size={16} />Refresh</button></header>
    <section className="spending-period-control glass-surface"><div className="period-switch"><button className={mode === 'current' ? 'active' : ''} onClick={() => setMode('current')}>This month</button><button className={mode === 'previous' ? 'active' : ''} onClick={() => setMode('previous')}>Previous month</button><button className={mode === 'custom' ? 'active' : ''} onClick={() => setMode('custom')}>Custom month</button></div>{mode === 'custom' && <label><CalendarDays size={16} /><input type="month" value={custom} onChange={(event) => setCustom(event.target.value)} /></label>}</section>
    {groups.length ? <div className="ai-spending-groups">{groups.map((group) => <section className="ai-spending-group glass-surface" key={group.currency}><header><div><small>{group.currency}</small><strong>{formatMinorNative(group.totalMinor, group.currency)}</strong><span>{group.transactionCount} analyzed transaction{group.transactionCount === 1 ? '' : 's'}</span></div><BarChart3 size={22} /></header><CategorySpendChart group={group} formatMinorNative={formatMinorNative} selectedMerchant={selectedCompany?.normalizedMerchant} onSelectMerchant={(company) => setSelected({ normalizedMerchant: company.normalizedMerchant, currency: group.currency })} /></section>)}</div> : <section className="guardian-empty glass-surface"><BrainCircuit size={28} /><strong>{transactionStatus === 'loading' || guardianStatus === 'connecting' ? 'Analyzing transactions…' : 'No AI & Cloud spending for this period'}</strong><p>WALLET will not invent chart data. This view appears only when real server-loaded transactions have Guardian intelligence.</p></section>}
    {selectedCompany && <aside className="ai-company-detail glass-surface"><header><div><small>COMPANY DETAIL</small><h2>{selectedCompany.canonicalName}</h2></div><button type="button" onClick={() => setSelected(null)}>×</button></header><div className="ai-company-detail-grid"><span><small>Category</small><strong>AI & Cloud</strong></span><span><small>Spent {periodLabel(period)}</small><strong>{formatMinorNative(selectedCompany.amountMinor, selectedCompany.currency)}</strong></span><span><small>Transactions</small><strong>{selectedCompany.transactionCount}</strong></span><span><small>Possible subscription</small><strong>{selectedCompany.possibleSubscription}</strong></span><span><small>Guardian confidence</small><strong>{selectedCompany.confidence}</strong></span></div><p>{selectedCompany.about}</p><div className="ai-company-recent"><strong>Recent transactions</strong>{selectedCompany.transactionIds.map((id) => <button key={id} onClick={() => navigate(`/activity/${id}`)}>Open transaction · {id.slice(0, 12)}</button>)}</div></aside>}
  </div>;
}
