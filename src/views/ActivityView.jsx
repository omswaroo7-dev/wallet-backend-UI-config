import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowDownLeft, ArrowLeft, ArrowUpRight, BrainCircuit, CalendarDays, Clock3, Download, ExternalLink, Filter, ReceiptText, Repeat2, Search, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { useServerStore } from '@/stores/serverStore';
import { useMoney } from '@/hooks/useMoney';
import { useGuardianStore } from '@/stores/guardianStore';
import BackendStatePanel from '@/components/states/BackendStatePanel';
import DemoBadge from '@/components/states/DemoBadge';
import { exportTransactionsCsv, exportTransactionsHtml } from '@/lib/exportTransactions';
import { formatTransactionDate, transactionCategory, transactionDirection, transactionTitle } from '@/lib/transactionPresentation';
import RecoveryPanel from '@/components/recovery/RecoveryPanel.jsx';
import ReceiptInbox from '@/components/recovery/ReceiptInbox.jsx';

const initials = (title) => String(title || 'Transaction').split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
const flowFor = (transaction) => transactionDirection(transaction) === 'incoming'
  ? { id: 'incoming', label: 'Money in', Icon: ArrowDownLeft }
  : transactionDirection(transaction) === 'outgoing'
    ? { id: 'outgoing', label: 'Money out', Icon: ArrowUpRight }
    : { id: 'neutral', label: 'Adjustment', Icon: SlidersHorizontal };

const withinLast30Days = (iso) => {
  const timestamp = Date.parse(iso);
  return Number.isFinite(timestamp) && Date.now() - timestamp <= 30 * 86400000;
};

export default function ActivityView() {
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('search') || '');
  const [status, setStatus] = useState('All');
  const [flow, setFlow] = useState('All'); const [reportPeriod, setReportPeriod] = useState('All'); const [reportKind, setReportKind] = useState('All'); const [reportCurrency, setReportCurrency] = useState('All'); const [customStart, setCustomStart] = useState(''); const [customEnd, setCustomEnd] = useState('');
  const navigate = useNavigate();
  const resource = useServerStore((state) => state.transactions); const walletId = useServerStore((state) => state.wallet.data?.walletId || '');
  const retry = useServerStore((state) => state.retry);
  const { currency, formatMinor, minorToMajor, convertMajor, formatMajor } = useMoney();
  const transactions = resource.data || []; const intelligence = useGuardianStore((state) => state.intelligence);
  const recent30 = transactions.filter((tx) => withinLast30Days(tx.createdAt));
  const sumDisplay = (items) => items.reduce((sum, tx) => {
    const major = minorToMajor(Math.abs(tx.amountMinor), tx.currency);
    const converted = convertMajor(major, tx.currency, currency);
    return sum + (typeof converted === 'number' && Number.isFinite(converted) ? converted : 0);
  }, 0);
  const inflowDisplay = sumDisplay(recent30.filter((tx) => transactionDirection(tx) === 'incoming'));
  const outflowDisplay = sumDisplay(recent30.filter((tx) => transactionDirection(tx) === 'outgoing'));
  const pending = transactions.filter((tx) => tx.status === 'pending');
  const pendingDisplay = sumDisplay(pending);

  const rows = useMemo(() => transactions.filter((row) => {
    const title = transactionTitle(row);
    const category = transactionCategory(row);
    const recoveryRefs = row.recovery?.references || {}; const refundRefs = row.refund?.references || {}; const haystack = `${title} ${category} ${row.reference || ''} ${row.amountMinor} ${row.currency} ${row.status} ${row.createdAt} ${new Date(row.createdAt).toLocaleDateString()} ${row.recovery?.status || ''} ${row.recipientId || ''} ${row.paymentAddress || ''} ${recoveryRefs.utr || ''} ${recoveryRefs.rrn || ''} ${recoveryRefs.arn || ''} ${recoveryRefs.refundId || ''} ${refundRefs.utr || ''} ${refundRefs.rrn || ''} ${refundRefs.arn || ''}`.toLowerCase();
    const matchesStatus = status === 'All' || row.status.toUpperCase() === status;
    const direction = transactionDirection(row);
    const rowFlow = direction === 'incoming' ? 'Money in' : direction === 'outgoing' ? 'Money out' : 'Adjustment';
    const created = Date.parse(row.createdAt); const now = new Date(); const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(); const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const matchesPeriod = reportPeriod === 'All' || (reportPeriod === 'Today' && created >= dayStart) || (reportPeriod === '7D' && created >= Date.now() - 7 * 86400000) || (reportPeriod === 'This month' && created >= monthStart) || (reportPeriod === 'Custom' && (!customStart || created >= new Date(`${customStart}T00:00:00`).getTime()) && (!customEnd || created <= new Date(`${customEnd}T23:59:59.999`).getTime()));
    const intel = intelligence[row.id]; const guardianCategory = intel?.walletId === row.walletId ? intel.merchant.primaryCategory : '';
    const matchesKind = reportKind === 'All' || (reportKind === 'Pending' && ['submitted','processing','pending','bank_pending','recipient_pending','reversal_pending','refund_pending','unknown'].includes(row.recovery?.status || row.status)) || (reportKind === 'Failed' && (row.recovery?.status || row.status) === 'failed') || (reportKind === 'Under review' && Boolean(row.review && !['resolved','released'].includes(row.review.status))) || (reportKind === 'New recipients' && row.type === 'payment_sent' && row.recipientId && transactions.filter((candidate) => candidate.walletId === row.walletId && candidate.recipientId === row.recipientId && candidate.type === 'payment_sent' && candidate.status === 'completed' && Date.parse(candidate.createdAt) < Date.parse(row.createdAt)).length === 0) || (reportKind === 'Payments' && row.type.startsWith('payment_')) || (reportKind === 'Refunds' && ['refund','reversal'].includes(row.type)) || (reportKind === 'Fees' && Number(row.paymentBreakdown?.feeMinor || 0) > 0) || (reportKind === 'Subscriptions' && Boolean(intel?.walletId === row.walletId && intel.subscription.possible)) || (reportKind === 'AI & Cloud' && ['AI & Cloud','Cloud Infrastructure'].includes(guardianCategory));
    return haystack.includes(query.toLowerCase()) && matchesStatus && (flow === 'All' || flow === rowFlow) && matchesPeriod && matchesKind && (reportCurrency === 'All' || row.currency === reportCurrency);
  }), [transactions, query, status, flow, reportPeriod, reportKind, reportCurrency, customStart, customEnd, intelligence]);
  const reportCurrencies = useMemo(() => [...new Set(transactions.map((tx) => tx.currency))].sort(), [transactions]);

  return (
    <div className="activity-page page-enter fintech-page">
      <header className="activity-head fintech-page-head">
        <div><span className="fintech-eyebrow">MONEY MOVEMENT <DemoBadge /></span><h1>Transaction History</h1><p>Transactions are rendered from authoritative WALLET responses. The frontend never creates completed ledger entries on its own. Display currency: {currency}.</p></div>
        <div className="activity-export-actions"><button className="fintech-primary-action" disabled={!rows.length} onClick={() => exportTransactionsCsv(rows, 'wallet-report.csv')}><Download size={17} />CSV</button><button className="fintech-primary-action secondary" disabled={!rows.length} onClick={() => exportTransactionsHtml(rows, 'WALLET Transaction Report', 'wallet-report.html')}><ReceiptText size={17} />HTML</button></div>
      </header>

      {(resource.status === 'success' || resource.status === 'empty' || (resource.stale && resource.data)) ? <>
        {resource.stale && <div className="offline-stale-banner"><AlertTriangle size={16} /><span><strong>Offline read-only data</strong><small>Last updated {resource.updatedAt ? new Date(resource.updatedAt).toLocaleString() : 'previously'}. Financial actions and authoritative refreshes are unavailable.</small></span></div>}
        <section className="activity-metrics">
          <article className="glass-surface transaction-metric incoming"><span><ArrowDownLeft size={21} />TOTAL INFLOW <small>30D LOADED</small></span><strong>{formatMajor(inflowDisplay, currency)}</strong><p>Server-loaded funds received</p><svg viewBox="0 0 260 45"><path d="M0 39 C30 39,42 30,70 30 S102 38,130 31 S172 22,195 27 S225 24,260 6" /></svg></article>
          <article className="glass-surface transaction-metric outgoing"><span><ArrowUpRight size={21} />TOTAL OUTFLOW <small>30D LOADED</small></span><strong>{formatMajor(outflowDisplay, currency)}</strong><p>Server-loaded payments and withdrawals</p><svg className="muted-line" viewBox="0 0 260 45"><path d="M0 22 C38 22,55 30,92 31 S146 25,180 20 S220 20,260 23" /></svg></article>
          <article className="pending-card glass-surface transaction-metric pending"><span><Clock3 size={21} />PENDING <small>SERVER STATUS</small></span><strong>{pending.length}</strong><p>{pending.length ? `${formatMajor(pendingDisplay, currency)} pending` : 'Backend reports no pending transactions in the loaded set'}</p><div><em>{pending.length ? 'Awaiting backend finality' : 'No pending records loaded'}</em></div></article>
        </section>

        <section className="activity-filterbar glass-surface">
          <label><Search size={21} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search transaction, merchant, category, reference, or amount…" /></label>
          <span />
          <select value={reportPeriod} onChange={(event) => setReportPeriod(event.target.value)} aria-label="Report period"><option>All</option><option>Today</option><option>7D</option><option>This month</option><option>Custom</option></select>
          <select value={reportKind} onChange={(event) => setReportKind(event.target.value)} aria-label="Report type"><option>All</option><option>Payments</option><option>Refunds</option><option>Fees</option><option>Subscriptions</option><option>AI & Cloud</option><option>Pending</option><option>Failed</option><option>Under review</option><option>New recipients</option></select>
          <select value={reportCurrency} onChange={(event) => setReportCurrency(event.target.value)} aria-label="Report currency"><option>All</option>{reportCurrencies.map((code) => <option key={code}>{code}</option>)}</select>
          <button type="button" onClick={() => setStatus(status === 'All' ? 'PENDING' : status === 'PENDING' ? 'COMPLETED' : 'All')}><Filter size={16} />{status === 'All' ? 'Status' : status}</button>
          <button type="button" onClick={() => setFlow(flow === 'All' ? 'Money in' : flow === 'Money in' ? 'Money out' : 'All')}><SlidersHorizontal size={16} />{flow === 'All' ? 'All flows' : flow}</button>
          {reportPeriod === 'Custom' && <div className="activity-date-range"><input type="date" value={customStart} onChange={(event) => setCustomStart(event.target.value)} aria-label="Report start date" /><span>to</span><input type="date" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} aria-label="Report end date" /></div>}
        </section>

        <section className="activity-table glass-surface transaction-ledger">
          <header><span>DATE &amp; TIME</span><span>COUNTERPARTY</span><span>FLOW / REFERENCE</span><span>STATUS</span><span>AMOUNT</span></header>
          {rows.map((row) => {
            const txFlow = flowFor(row);
            const FlowIcon = txFlow.Icon;
            const date = formatTransactionDate(row.createdAt);
            const title = transactionTitle(row);
            const category = transactionCategory(row);
            return <button className={`activity-row transaction-row ${txFlow.id}`} key={row.id} onClick={() => navigate(`/activity/${row.id}`)}>
              <span className="date-cell"><strong>{date.date}</strong><small>{date.time}</small></span>
              <span className="counterparty"><i>{initials(title)}</i><span><strong>{title}</strong><small>{category}</small></span></span>
              <span className="transaction-flow-cell"><i className={`flow-icon ${txFlow.id}`}><FlowIcon size={15} /></i><span><strong>{txFlow.label}</strong><small>{row.reference || row.id}</small></span></span>
              <span><em className={`status ${row.status}`}>{row.status.toUpperCase()}</em></span>
              <span className={`amount-cell ${txFlow.id}`}><strong>{txFlow.id === 'incoming' ? '+' : txFlow.id === 'outgoing' ? '-' : ''}{formatMinor(Math.abs(row.amountMinor), row.currency)}</strong><small>{row.currency}</small></span>
            </button>;
          })}
          {!rows.length && <div className="activity-empty-state"><BackendStatePanel status="empty" title="No matching transactions" message="The loaded backend records do not match these filters." compact /></div>}
        </section>
        <ReceiptInbox walletId={walletId} transactions={transactions} onOpenTransaction={(transactionId) => navigate(`/activity/${transactionId}`)} />
      </> : <BackendStatePanel status={resource.status} title="Transaction data unavailable" message={resource.error || 'WALLET will not substitute demo transactions in production mode.'} onRetry={() => void retry()} />}
    </div>
  );
}

export function TransactionDetailsView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const resource = useServerStore((state) => state.transactions); const walletId = useServerStore((state) => state.wallet.data?.walletId || '');
  const retry = useServerStore((state) => state.retry);
  const guardianStatus = useGuardianStore((state) => state.status);
  const intelligenceMap = useGuardianStore((state) => state.intelligence);
  const loadIntelligence = useGuardianStore((state) => state.loadTransaction);
  const { formatMinor } = useMoney();
  const transaction = (resource.data || []).find((item) => item.id === id);
  const intelligence = id && transaction && intelligenceMap[id]?.walletId === transaction.walletId ? intelligenceMap[id] : null;

  useEffect(() => { if (id && transaction) void loadIntelligence(id); }, [id, transaction?.id, loadIntelligence]);

  if (resource.status !== 'success' && resource.status !== 'empty' && !(resource.stale && resource.data)) return <div className="page-enter"><BackendStatePanel status={resource.status} title="Transaction unavailable" message={resource.error || undefined} onRetry={() => void retry()} /></div>;
  if (!transaction) return <div className="page-enter"><button className="transfer-back" type="button" onClick={() => navigate('/activity')}><ArrowLeft size={17} />Back to activity</button><BackendStatePanel status="empty" title="Transaction not found" message="The backend-loaded transaction set does not contain this ID." /></div>;

  const direction = transactionDirection(transaction);
  const date = formatTransactionDate(transaction.createdAt);
  const breakdown = transaction.paymentBreakdown;
  const review = transaction.review;
  const dispute = transaction.dispute;
  const safeSource = (url) => { try { const parsed = new URL(url); return parsed.protocol === 'https:' ? parsed.toString() : ''; } catch { return ''; } };

  return <div className="transaction-detail-page smart-receipt-page page-enter">
    <button className="transfer-back" type="button" onClick={() => navigate('/activity')}><ArrowLeft size={17} />Back to activity</button>
    <section className="glass-surface transaction-detail-card smart-receipt-hero"><span className={`detail-flow-icon ${direction}`}><ReceiptText size={22} /></span><span className="fintech-eyebrow">SMART MERCHANT RECEIPT</span><h1>{transactionTitle(transaction)}</h1><p>{transaction.description || transactionCategory(transaction)}</p><strong className={`detail-amount ${direction}`}>{direction === 'incoming' ? '+' : direction === 'outgoing' ? '-' : ''}{formatMinor(Math.abs(transaction.amountMinor), transaction.currency)}</strong><div className="transaction-detail-grid">{[['Status', transaction.status], ['Type', transaction.type], ['Reference', transaction.reference || transaction.id], ['Created', `${date.date} ${date.time}`], ['Currency', transaction.currency], ['Wallet ID', transaction.walletId]].map(([label, value]) => <span key={label}><small>{label}</small><strong>{value}</strong></span>)}</div><small className="server-authority-note">Transaction amount, ownership and status are displayed exactly as returned by the WALLET backend.</small></section>

    <RecoveryPanel transaction={transaction} transactions={resource.data || []} onPrepareRetry={(tx) => navigate(`/transfer/send?intentRecipient=${encodeURIComponent(tx.recipientId || tx.counterpartyDisplayName || '')}&intentAmountMinor=${Math.abs(tx.amountMinor)}&intentCurrency=${encodeURIComponent(tx.currency)}`)} />

    <div className="smart-receipt-grid">
      <section className="glass-surface smart-receipt-section"><header><ShieldCheck size={19} /><div><small>AUTHORITATIVE PAYMENT TERMS</small><h2>Fee & FX breakdown</h2></div></header>{breakdown ? <div className="smart-receipt-facts"><span><small>Amount</small><strong>{formatMinor(breakdown.amountMinor, breakdown.currency)}</strong></span><span><small>Fee</small><strong>{formatMinor(breakdown.feeMinor, breakdown.currency)}</strong></span><span><small>Recipient receives</small><strong>{formatMinor(breakdown.recipientReceivesMinor, breakdown.destinationCurrency || breakdown.currency)}</strong></span><span><small>Total charged</small><strong>{formatMinor(breakdown.totalChargedMinor, breakdown.sourceCurrency || breakdown.currency)}</strong></span><span><small>Exchange rate</small><strong>{breakdown.exchangeRate ? breakdown.exchangeRate.toLocaleString(undefined, { maximumFractionDigits: 8 }) : 'No conversion reported'}</strong></span><span><small>Conversion spread</small><strong>{breakdown.conversionSpreadBps !== undefined ? `${(breakdown.conversionSpreadBps / 100).toFixed(2)}%` : 'Not supplied'}</strong></span><span><small>Payment source</small><strong>{breakdown.paymentSourceLabel || 'Not supplied'}</strong></span></div> : <p className="smart-receipt-empty">The backend did not attach a fee/FX breakdown to this transaction. WALLET does not reconstruct or guess it locally.</p>}</section>

      <section className="glass-surface smart-receipt-section guardian-receipt"><header><BrainCircuit size={19} /><div><small>LOCAL GUARDIAN</small><h2>Merchant intelligence</h2></div></header>{intelligence ? <><div className="merchant-intel-title"><span>{intelligence.merchant.canonicalName.slice(0, 2).toUpperCase()}</span><div><strong>{intelligence.merchant.canonicalName}</strong><small>{intelligence.merchant.primaryCategory}{intelligence.merchant.secondaryCategory ? ` · ${intelligence.merchant.secondaryCategory}` : ''}</small></div><em>{intelligence.confidence} confidence</em></div><p>{intelligence.merchant.description || intelligence.likelyPurpose}</p><div className="smart-receipt-facts"><span><small>Likely payment purpose</small><strong>{intelligence.likelyPurpose}</strong></span><span><small>Industry</small><strong>{intelligence.merchant.industry || 'Unknown'}</strong></span><span><small>Merchant cache</small><strong>{intelligence.merchant.researchedAt ? 'Researched & cached' : 'Local classification'}</strong></span></div>{intelligence.merchant.sources?.length > 0 && <div className="guardian-source-list">{intelligence.merchant.sources.map((source, index) => { const href = safeSource(source.url); return href ? <a key={`${source.url}-${index}`} href={href} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} />{source.label}</a> : <span key={`${source.label}-${index}`}>{source.label}</span>; })}</div>}<small className="guardian-purpose-note">Guardian identifies the company and likely transaction type. It does not claim to know your exact personal reason for paying.</small></> : <p className="smart-receipt-empty">Guardian intelligence is {guardianStatus.replaceAll('_', ' ')} or this transaction has not been analyzed yet.</p>}</section>

      <section className="glass-surface smart-receipt-section"><header><Repeat2 size={19} /><div><small>PATTERN INTELLIGENCE</small><h2>Recurring & duplicate signals</h2></div></header>{intelligence ? <div className="smart-receipt-facts"><span><small>Possible recurring payment</small><strong>{intelligence.subscription.possible ? `Yes · ${intelligence.subscription.confidence} confidence` : 'Not detected'}</strong></span><span><small>Next payment approximately</small><strong>{intelligence.subscription.nextExpectedAt ? new Date(intelligence.subscription.nextExpectedAt).toLocaleDateString() : 'Not predicted'}</strong></span><span><small>Price change</small><strong>{intelligence.subscription.priceChangeMinor ? `${intelligence.subscription.priceChangeMinor > 0 ? '+' : ''}${formatMinor(intelligence.subscription.priceChangeMinor, transaction.currency)}` : 'No detected change'}</strong></span><span><small>Possible duplicate</small><strong>{intelligence.duplicate.possible ? `Review recommended${intelligence.duplicate.timeDeltaMinutes !== undefined ? ` · ${intelligence.duplicate.timeDeltaMinutes} min apart` : ''}` : 'Not detected'}</strong></span><span><small>Unusual signal</small><strong>{intelligence.unusual.unusual ? `Review recommended · ${intelligence.unusual.score}/100` : 'No strong signal'}</strong></span></div> : <p className="smart-receipt-empty">Pattern intelligence becomes available after Guardian analyzes the server-loaded transaction history.</p>}</section>

      <section className="glass-surface smart-receipt-section"><header><AlertTriangle size={19} /><div><small>SERVER CASE STATUS</small><h2>Review & resolution</h2></div></header>{review || dispute ? <div className="smart-receipt-facts">{review && <><span><small>Funds review</small><strong>{review.status}</strong></span><span><small>Why reviewed</small><strong>{review.reasonSummary}</strong></span><span><small>Started</small><strong>{new Date(review.startedAt).toLocaleString()}</strong></span><span><small>Next expected step</small><strong>{review.nextExpectedStep || 'Not supplied'}</strong></span><span><small>Escalation</small><strong>{review.escalationStatus || 'Not supplied'}</strong></span></>}{dispute && <><span><small>Dispute case</small><strong>{dispute.status}</strong></span><span><small>Reason</small><strong>{dispute.reason}</strong></span><span><small>Deadline</small><strong>{dispute.deadlineAt ? new Date(dispute.deadlineAt).toLocaleString() : 'Not supplied'}</strong></span><span><small>Refund status</small><strong>{dispute.refundStatus || 'Not supplied'}</strong></span><span><small>Appeal</small><strong>{dispute.appealStatus || 'Not supplied'}</strong></span></>}</div> : <p className="smart-receipt-empty">The backend did not report a funds-review or dispute case for this transaction.</p>}<button className="receipt-resolution-link" type="button" onClick={() => navigate('/wallet/controls')}>Open Control & Resolution Center</button></section>
    </div>
    <section className="glass-surface receipt-explain-panel"><div><small>EXPLAIN THIS</small><strong>Ask Wallet AI for a concise explanation using structured WALLET / Guardian fields.</strong></div><div>{breakdown && <button onClick={() => navigate(`/wallet-ai?explain=fee&transactionId=${encodeURIComponent(transaction.id)}`)}>Explain this fee / FX</button>}{review && <button onClick={() => navigate(`/wallet-ai?explain=hold&transactionId=${encodeURIComponent(transaction.id)}`)}>Explain this hold</button>}{dispute && <button onClick={() => navigate(`/wallet-ai?explain=dispute&transactionId=${encodeURIComponent(transaction.id)}`)}>Explain this dispute</button>}{intelligence && <button onClick={() => navigate(`/wallet-ai?explain=subscription&transactionId=${encodeURIComponent(transaction.id)}`)}>Explain this subscription signal</button>}{intelligence && <button onClick={() => navigate(`/wallet-ai?explain=merchant&transactionId=${encodeURIComponent(transaction.id)}`)}>Explain this merchant</button>}</div></section>
  </div>;
}
