import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, Archive, BarChart3, Bot, BrainCircuit, Building2, CircleAlert, Cloud, GitBranch, ListTree, Radar, RefreshCw, Repeat2, SearchCheck } from 'lucide-react';
import { useGuardianStore } from '@/stores/guardianStore';
import { useServerStore } from '@/stores/serverStore';
import { useMoney } from '@/hooks/useMoney';
import DemoBadge from '@/components/states/DemoBadge';

const sumLabel = (values, formatMinorNative) => {
  const entries = Object.entries(values || {});
  return entries.length ? entries.map(([currency, amount]) => formatMinorNative(amount, currency)).join(' + ') : '—';
};

function GuardianMetric({ icon: Icon, label, value, detail, tone = '' }) {
  return <article className={`guardian-metric glass-surface ${tone}`}><span><Icon size={19} /></span><div><small>{label}</small><strong>{value}</strong><p>{detail}</p></div></article>;
}

export default function GuardianView() {
  const navigate = useNavigate();
  const status = useGuardianStore((state) => state.status);
  const message = useGuardianStore((state) => state.message);
  const monitor = useGuardianStore((state) => state.monitor);
  const timeline = useGuardianStore((state) => state.timeline);
  const walletId = useGuardianStore((state) => state.walletId);
  const refresh = useGuardianStore((state) => state.refresh);
  const transactions = useServerStore((state) => state.transactions.data || []);
  const demoMode = useServerStore((state) => state.demoMode);
  const { formatMinorNative } = useMoney();
  const transactionMap = useMemo(() => new Map(transactions.map((tx) => [tx.id, tx])), [transactions]);

  const metrics = monitor ? [
    [Activity, 'Transactions analyzed', String(monitor.transactionsAnalyzed), 'Local analysis of loaded server transactions'],
    [Building2, 'Companies understood', String(monitor.companiesUnderstood), 'Merchant identities cached locally'],
    [Cloud, 'AI & Cloud spending', sumLabel(monitor.aiCloudSpendMinorByCurrency, formatMinorNative), 'Completed transactions only'],
    [Repeat2, 'Possible subscriptions', String(monitor.possibleSubscriptions), 'Pattern-based, never claimed as confirmed'],
    [SearchCheck, 'New merchants', String(monitor.newMerchants), 'First observed in the last 30 days'],
    [CircleAlert, 'Unusual transactions', String(monitor.unusualTransactions), 'Review signals, not fraud verdicts'],
    [Radar, 'Research queue', String(monitor.researchQueue), 'Unknown merchants waiting for public research'],
    [BrainCircuit, 'Guardian status', monitor.guardianStatus, 'Intelligence authority only'],
  ] : [];

  return <div className="guardian-page page-enter fintech-page">
    <header className="fintech-page-head guardian-head"><div><span className="fintech-eyebrow"><Bot size={14} /> GUARDIAN · LOCAL INTELLIGENCE</span><h1>Merchant & Spending Intelligence</h1><p>Guardian analyzes server-loaded transactions locally, researches unknown merchants when needed, and never owns balances or executes money movement.</p></div><div className="guardian-head-actions"><DemoBadge /><button type="button" onClick={() => void refresh(walletId)} disabled={!walletId}><RefreshCw size={16} />Refresh intelligence</button></div></header>

    <section className={`guardian-runtime-banner glass-surface status-${status}`}><span className="guardian-pulse" /><div><strong>{status.replaceAll('_', ' ')}</strong><p>{message}</p></div><code>127.0.0.1 only</code></section>

    {monitor && <section className="guardian-metric-grid">{metrics.map(([Icon, label, value, detail], index) => <GuardianMetric key={label} icon={Icon} label={label} value={value} detail={detail} tone={index === 2 ? 'accent' : ''} />)}</section>}

    <section className="guardian-command-grid">
      <button className="glass-surface" onClick={() => navigate('/guardian/ai-spending')}><BarChart3 size={25} /><span><strong>AI & Cloud Spending</strong><small>Monthly company comparison without mixing currencies</small></span></button>
      <button className="glass-surface" onClick={() => navigate('/guardian/money-map')}><ListTree size={25} /><span><strong>Money Map</strong><small>Drill from categories → merchants → real transactions</small></span></button>
      <button className="glass-surface" onClick={() => navigate('/guardian/archives')}><Archive size={25} /><span><strong>Monthly Archives</strong><small>Receipt archive metadata and month-end exports</small></span></button>
      <button className="glass-surface" onClick={() => navigate('/wallet/controls')}><GitBranch size={25} /><span><strong>Control & Resolution Center</strong><small>Subscriptions, reviews, disputes and payment-source locks</small></span></button>
    </section>

    <section className="guardian-timeline glass-surface"><header><div><span className="fintech-eyebrow">LIVE GUARDIAN TIMELINE</span><h2>What Guardian understands</h2></div><small>{demoMode ? 'DEMO fixtures are isolated and labelled' : 'Production timeline is derived only from server transactions'}</small></header>
      <div className="guardian-timeline-list">{timeline.map((item) => {
        const tx = transactionMap.get(item.transactionId);
        const flags = [item.subscription.possible ? 'Possible recurring payment' : '', item.duplicate.possible ? 'Possible duplicate · review recommended' : '', item.unusual.unusual ? 'Higher than usual · review recommended' : ''].filter(Boolean);
        return <button key={item.transactionId} type="button" onClick={() => navigate(`/activity/${item.transactionId}`)}><span className="guardian-company-mark">{item.merchant.canonicalName.slice(0, 2).toUpperCase()}</span><span className="guardian-timeline-copy"><strong>{item.merchant.canonicalName}</strong><small>{item.merchant.primaryCategory} · {item.likelyPurpose}</small><em>{flags.join(' · ') || `Confidence ${item.confidence}`}</em></span><span className="guardian-timeline-amount"><strong>{tx ? formatMinorNative(Math.abs(tx.amountMinor), tx.currency) : 'Server transaction'}</strong><small>{tx?.status || 'loaded'}</small></span></button>;
      })}{!timeline.length && <div className="guardian-empty"><BrainCircuit size={26} /><strong>No Guardian intelligence yet</strong><p>Guardian waits for authoritative WALLET transactions; it does not manufacture a production timeline.</p></div>}</div>
    </section>
  </div>;
}
