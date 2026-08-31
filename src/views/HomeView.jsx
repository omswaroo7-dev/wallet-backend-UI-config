import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowDownLeft, Bot, CreditCard, DatabaseZap, Droplets, Grid3X3, HeartPulse, MoreHorizontal, Plane, Send, SlidersHorizontal, Split, Utensils } from 'lucide-react';
import { useServerStore } from '@/stores/serverStore';
import { useMoney } from '@/hooks/useMoney';
import BackendStatePanel from '@/components/states/BackendStatePanel';
import DemoBadge from '@/components/states/DemoBadge';
import StarterCreditStatusCard from '@/components/StarterCreditStatusCard';
import { formatTransactionDate, transactionCategory, transactionDirection, transactionTitle } from '@/lib/transactionPresentation';
import { deriveAttentionItems } from '@/recovery/recoveryEngine';
import { useGuardianStore } from '@/stores/guardianStore';
import { desktopBridge } from '@/platform/desktopBridge';
import { useEffect, useState } from 'react';

export default function HomeView() {
  const navigate = useNavigate();
  const walletResource = useServerStore((state) => state.wallet);
  const transactionsResource = useServerStore((state) => state.transactions);
  const cardsResource = useServerStore((state) => state.cards);
  const banksResource = useServerStore((state) => state.banks);
  const userResource = useServerStore((state) => state.user);
  const retry = useServerStore((state) => state.retry);
  const demoMode = useServerStore((state) => state.demoMode);
  const connection = useServerStore((state) => state.connection); const guardianStatus = useGuardianStore((state) => state.status); const walletId = useServerStore((state) => state.session?.walletId || state.wallet.data?.walletId || ''); const [modelStatus, setModelStatus] = useState('unknown'); const [autopayAttention, setAutopayAttention] = useState([]);
  const { currency, formatMinor } = useMoney();
  const wallet = walletResource.data;
  const transactions = transactionsResource.data || [];
  const cards = cardsResource.data || []; const banks = banksResource.data || [];
  const user = userResource.data;
  const recent = transactions.slice(0, 3); const transactionAttention = deriveAttentionItems(transactions).slice(0, 6); const attention = [...autopayAttention, ...transactionAttention].slice(0, 6);
  useEffect(() => { let active = true; const bridge = desktopBridge(); if (!bridge) { setModelStatus('unknown'); return undefined; } void bridge.ai.status().then((result) => { if (active) setModelStatus(result.status === 'ready' ? 'available' : result.status === 'loading' ? 'degraded' : 'unavailable'); }).catch(() => { if (active) setModelStatus('unavailable'); }); return () => { active = false; }; }, []);
  useEffect(() => { const bridge=desktopBridge(); if(!walletId||!bridge?.autopay){setAutopayAttention([]);return;} void bridge.autopay.list(walletId).then((rules)=>setAutopayAttention(rules.filter((rule)=>['needs_attention','failed'].includes(rule.status)).map((rule)=>({id:`autopay:${rule.id}`,kind:'autopay',severity:'warning',title:`AutoPay ${rule.status.replaceAll('_',' ')}`,detail:`${rule.recipientDisplayName} · ${rule.lastFailureReason || 'Review this scheduled payment.'}`,ruleId:rule.id})))).catch(()=>setAutopayAttention([])); }, [walletId]);
  const primaryCard = cards.find((card) => card.preferred) || cards[0];
  const actionItems = [
    { label: 'Send/Receive', icon: Send, to: '/transfer/send' },
    { label: 'Split Bill', icon: Split, to: '/transfer/send?mode=request' },
    { label: 'Cards', icon: CreditCard, to: '/wallet' },
    { label: 'Wallet AI', icon: Bot, to: '/wallet-ai', accent: true },
  ];
  const iconFor = (category = '') => category.toLowerCase().includes('dining') ? Utensils : category.toLowerCase().includes('travel') ? Plane : ArrowDownLeft;
  const spendLimit = wallet?.dailySpendLimitMinor;
  const dailySpent = wallet?.dailySpentMinor;
  const spendPercent = spendLimit && dailySpent !== undefined ? Math.min(100, (dailySpent / spendLimit) * 100) : null;
  const totalWealthAvailable = wallet && Number.isSafeInteger(wallet.totalWealthMinor);

  return (
    <div className="strategy-dashboard page-enter">
      <div className="truthful-page-marker"><DemoBadge /><span><DatabaseZap size={14} />Financial values on this page originate from the WALLET service.</span></div>
      <button type="button" className="workspace-map-launcher glass-surface" onClick={() => navigate('/workspace')}><span><Grid3X3 size={18}/><strong>WALLET Workspace</strong></span><small>Open every interface and control surface →</small></button>
      {wallet?.starterCredit && <StarterCreditStatusCard starterCredit={wallet.starterCredit} demo={demoMode} />}
      <section className="strategy-top-grid">
        <article className="wealth-panel glass-surface">
          {(walletResource.status === 'success' || (walletResource.stale && wallet)) && wallet ? <>
            {walletResource.stale && <div className="offline-stale-banner compact"><AlertTriangle size={14}/><span><strong>Cached financial view</strong><small>Last updated {walletResource.updatedAt ? new Date(walletResource.updatedAt).toLocaleString() : 'previously'}.</small></span></div>}
            <div className="wealth-head">
              <div><span className="wealth-label"><i />TOTAL WEALTH · {currency}</span><div className="wealth-value">{totalWealthAvailable ? formatMinor(wallet.totalWealthMinor, wallet.currency) : <span className="financial-unavailable">Unavailable</span>}</div></div>
              <button aria-label="Wealth options"><MoreHorizontal size={22} /></button>
            </div>
            <div className="wealth-bottom">
              <div className="spend-limit">
                <div><span>Daily Spend Limit</span><strong>{spendPercent === null ? '—' : `${Math.round(spendPercent)}%`}</strong></div>
                <div className="limit-track"><i style={{ width: `${spendPercent ?? 0}%` }} /></div>
                <footer><span>{dailySpent === undefined ? 'Server value unavailable' : `${formatMinor(dailySpent, wallet.currency)} spent`}</span><span>{spendLimit === undefined || dailySpent === undefined ? '—' : `${formatMinor(Math.max(0, spendLimit - dailySpent), wallet.currency)} left`}</span></footer>
              </div>
              <div className="cash-flow"><div><span>Projected EOM Cash Flow</span><strong>{wallet.projectedCashFlowMinor === undefined ? 'Unavailable' : `${wallet.projectedCashFlowMinor >= 0 ? '+' : '-'}${formatMinor(Math.abs(wallet.projectedCashFlowMinor), wallet.currency)}`}</strong></div><div className="cash-ring"><Droplets size={18} /></div></div>
            </div>
          </> : <BackendStatePanel status={walletResource.status} title="Unable to load wealth" message={walletResource.error || 'WALLET will not invent a balance while the backend is unavailable.'} onRetry={() => void retry()} />}
        </article>
        <div className="strategy-actions">{actionItems.map(({ label, icon: Icon, to, accent }) => <button key={label} className={accent ? 'accent' : ''} onClick={() => navigate(to)}><span className="action-icon"><Icon size={23} /></span><strong>{label}</strong></button>)}</div>
      </section>

      <section className="home-recovery-grid"><article className="glass-surface needs-attention-card"><header><div><AlertTriangle size={18}/><span><small>NEEDS ATTENTION</small><h2>{attention.length ? `${attention.length} item${attention.length === 1 ? '' : 's'} need attention` : 'Nothing needs attention'}</h2></span></div><button onClick={() => navigate('/activity')}>Open Activity</button></header><div>{attention.slice(0,4).map((item) => <button key={item.id} onClick={() => navigate(item.kind==='autopay'?'/settings?tab=autopay':`/activity/${item.transactionId}`)}><span className={`attention-dot ${item.severity}`}/><span><strong>{item.title}</strong><small>{item.detail}</small></span><em>View →</em></button>)}{!attention.length && <p>No unresolved transactions, pending refunds, active reviews, dispute deadlines, or AutoPay issues were found.</p>}</div></article><article className="glass-surface payment-health-card"><header><HeartPulse size={18}/><div><small>PAYMENT HEALTH</small><h2>Local diagnostics</h2></div></header><div><span><small>WALLET backend</small><strong>{connection.status === 'connected' ? 'Available' : connection.status === 'degraded' ? 'Degraded' : connection.status === 'offline' ? 'Unavailable' : 'Unknown'}</strong></span><span><small>Guardian</small><strong>{guardianStatus === 'ready' ? 'Available' : guardianStatus === 'degraded' ? 'Degraded' : ['offline','not_configured'].includes(guardianStatus) ? 'Unavailable' : 'Unknown'}</strong></span><span><small>Wallet AI model</small><strong>{modelStatus === 'available' ? 'Available' : modelStatus === 'degraded' ? 'Degraded' : modelStatus === 'unavailable' ? 'Unavailable' : 'Unknown'}</strong></span><span><small>Payment network</small><strong>Unknown</strong></span><span><small>Linked bank</small><strong>{banksResource.status === 'success' || banksResource.status === 'empty' ? (banks.some((bank) => bank.status === 'verified') ? (banks.some((bank) => ['restricted','disconnected'].includes(bank.status)) ? 'Degraded' : 'Available') : banks.some((bank) => bank.status === 'pending') ? 'Unknown' : 'Unavailable') : banksResource.stale && banks.length ? 'Degraded' : 'Unknown'}</strong></span><span><small>Market data</small><strong>On demand</strong></span></div><p>Local diagnostics never turn a single failed payment into a claim that a bank or payment network is globally down.</p></article></section>

      <section className="strategy-lower-grid">
        <div className="connected-assets">
          <header><h2>Connected Assets</h2><button onClick={() => navigate('/wallet')}>View All →</button></header>
          <div className="asset-cards">
            {(cardsResource.status === 'success' || (cardsResource.stale && cardsResource.data)) && primaryCard ? <button className="metal-card glass-surface" onClick={() => navigate('/wallet')}>
              <div className="metal-top"><span>{primaryCard.label.toUpperCase()}</span><span className="contactless">)))</span></div>
              <div className="metal-number">•••• &nbsp;•••• &nbsp;•••• &nbsp;{primaryCard.last4}</div>
              <div className="metal-footer"><span>{user?.name || 'Account holder'}</span><span>{primaryCard.expiryMonth && primaryCard.expiryYear ? `${String(primaryCard.expiryMonth).padStart(2, '0')}/${String(primaryCard.expiryYear).slice(-2)}` : 'Expiry not supplied'}</span></div>
            </button> : <div className="metal-card glass-surface"><BackendStatePanel status={cardsResource.status} title="Card data unavailable" message={cardsResource.error || undefined} compact /></div>}
            <button className="bank-card glass-surface" onClick={() => navigate('/wallet')}>
              <div><span className="bank-logo">W</span><strong>WALLET</strong><span className="bank-mark">▥</span></div>
              <footer><small>Available Balance · {currency}</small><strong>{(walletResource.status === 'success' || (walletResource.stale && wallet)) && wallet ? formatMinor(wallet.availableBalanceMinor, wallet.currency) : 'Unavailable'}</strong></footer>
            </button>
          </div>
        </div>
        <div className="recent-ledger">
          <header><h2>Recent Ledger</h2><button onClick={() => navigate('/activity')} aria-label="Open activity"><SlidersHorizontal size={20} /></button></header>
          <div className="ledger-list">
            {transactionsResource.status === 'success' || transactionsResource.status === 'empty' || (transactionsResource.stale && transactionsResource.data) ? <>{transactionsResource.stale && <div className="offline-stale-ledger-note">Cached · last updated {transactionsResource.updatedAt ? new Date(transactionsResource.updatedAt).toLocaleString() : 'previously'}</div>}{recent.map((tx) => {
              const category = transactionCategory(tx);
              const Icon = iconFor(category);
              const direction = transactionDirection(tx);
              const date = formatTransactionDate(tx.createdAt);
              return <button key={tx.id} onClick={() => navigate(`/activity/${tx.id}`)}><span className={`ledger-icon ${direction === 'incoming' ? 'positive' : ''}`}><Icon size={20} /></span><span className="ledger-name"><strong>{transactionTitle(tx)}</strong><small>{category}</small></span><span className={`ledger-amount ${direction === 'incoming' ? 'positive' : ''}`}><strong>{direction === 'incoming' ? '+' : direction === 'outgoing' ? '-' : ''} {formatMinor(Math.abs(tx.amountMinor), tx.currency)}</strong><small>{date.date} · {tx.status}</small></span></button>;
            })}{!recent.length && <BackendStatePanel status="empty" compact />}</> : <BackendStatePanel status={transactionsResource.status} title="Transaction data unavailable" message={transactionsResource.error || undefined} onRetry={() => void retry()} compact />}
          </div>
        </div>
      </section>
    </div>
  );
}
