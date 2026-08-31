import { ArrowUpRight, Building2, CreditCard, ListTree, LockKeyhole, Plus, Repeat2, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useServerStore } from '@/stores/serverStore';
import { useMoney } from '@/hooks/useMoney';
import FXConverter from '@/components/FXConverter.jsx';
import BackendStatePanel from '@/components/states/BackendStatePanel';
import DemoBadge from '@/components/states/DemoBadge';
import { formatTransactionDate, transactionDirection, transactionTitle } from '@/lib/transactionPresentation';

export default function WalletView() {
  const navigate = useNavigate();
  const walletResource = useServerStore((state) => state.wallet);
  const cardsResource = useServerStore((state) => state.cards);
  const banksResource = useServerStore((state) => state.banks);
  const transactionsResource = useServerStore((state) => state.transactions);
  const retry = useServerStore((state) => state.retry);
  const wallet = walletResource.data;
  const cards = cardsResource.data || [];
  const banks = banksResource.data || [];
  const transactions = transactionsResource.data || [];
  const { currency, formatMinor } = useMoney();

  return (
    <div className="wallet-reference-page page-enter">
      <div className="wallet-main-column">
        <section className="wallet-balance glass-surface">
          {walletResource.status === 'success' && wallet ? <><div><span>Available Wallet Balance · {currency}</span><strong>{formatMinor(wallet.availableBalanceMinor, wallet.currency)}</strong><small>Backend updated {new Date(wallet.updatedAt).toLocaleString()}</small></div><div><button disabled title="Deposit funding requires a future backend flow."><Plus size={18} />Add Funds · Backend</button><button className="secondary" disabled title="Withdrawals require a future backend flow."><ArrowUpRight size={18} />Withdraw · Backend</button></div></> : <BackendStatePanel status={walletResource.status} title="Wallet balance unavailable" message={walletResource.error || 'No local balance is used as a fallback.'} onRetry={() => void retry()} />}
        </section>

        <div className="truthful-page-marker"><DemoBadge /><span>FX conversion is display/reference data only. Money ownership remains with the server walletId.</span></div>
        <FXConverter />

        <section className="payment-methods">
          <header><h2>Payment Methods</h2><button onClick={() => navigate('/settings?tab=payments')}><Plus size={17} />Manage</button></header>
          <div className="payment-grid">
            {cardsResource.status === 'success' || cardsResource.status === 'empty' ? <>{cards.map((card) => <article className="glass-surface" key={card.id}><div className="card-symbol">{card.brand === 'VISA' ? '◉' : '●●'}</div>{card.preferred && <span className="preferred">PREFERRED</span>}<strong>•••• •••• •••• {card.last4}</strong><footer><div><span>{card.brand} {card.type.toUpperCase()}</span><small>{card.expiryMonth && card.expiryYear ? `Exp ${String(card.expiryMonth).padStart(2, '0')}/${String(card.expiryYear).slice(-2)}` : card.status || 'Status from backend'}</small></div><button className="card-preferred-button" disabled title="Changing the default card requires a backend mutation.">{card.preferred ? 'Default' : 'Backend required'}</button></footer></article>)}{!cards.length && <div className="glass-surface"><BackendStatePanel status="empty" title="No linked cards" message="The backend returned no cards." compact /></div>}</> : <div className="glass-surface"><BackendStatePanel status={cardsResource.status} title="Card data unavailable" message={cardsResource.error || undefined} compact /></div>}
            <button className="link-card" onClick={() => navigate('/settings?tab=payments')}><CreditCard size={30} /><span>Link New Card</span><small>Requires backend</small></button>
          </div>
        </section>

        <section className="bank-accounts"><h2>Bank Accounts</h2>{banksResource.status === 'success' || banksResource.status === 'empty' ? <>{banks.map((bank) => <article className="glass-surface" key={bank.id}><div><span><Building2 size={21} /></span><div><strong>{bank.name}</strong><small>{bank.type} · •••• {bank.last4}</small></div></div><em>{bank.status}</em></article>)}{!banks.length && <BackendStatePanel status="empty" title="No linked bank accounts" compact />}</> : <BackendStatePanel status={banksResource.status} title="Bank data unavailable" message={banksResource.error || undefined} compact />}<button onClick={() => navigate('/settings?tab=payments')}><span><Plus size={20} /></span>Manage Bank Accounts</button></section>

        <section className="wallet-ledger-panel glass-surface"><header><h2>Recent Wallet Activity</h2><button onClick={() => navigate('/activity')}>View all</button></header>{transactionsResource.status === 'success' || transactionsResource.status === 'empty' ? <>{transactions.slice(0, 4).map((tx) => { const direction = transactionDirection(tx); const date = formatTransactionDate(tx.createdAt); return <button key={tx.id} onClick={() => navigate(`/activity/${tx.id}`)}><span><strong>{transactionTitle(tx)}</strong><small>{tx.type.replaceAll('_', ' ')} · {date.date}</small></span><em className={direction === 'incoming' ? 'positive' : ''}>{direction === 'incoming' ? '+' : direction === 'outgoing' ? '-' : ''}{formatMinor(Math.abs(tx.amountMinor), tx.currency)}</em></button>; })}{!transactions.length && <BackendStatePanel status="empty" compact />}</> : <BackendStatePanel status={transactionsResource.status} title="Activity unavailable" message={transactionsResource.error || undefined} compact />}</section>
      </div>

      <aside className="wallet-side-column">
        <section className="quick-settings glass-surface"><h2>Quick Settings</h2>{[
          ['Online Purchases', 'Allow transactions online'],
          ['Contactless Payments', 'Tap to pay with linked cards'],
          ['Low Balance Alerts', 'Server-managed financial alert rule'],
        ].map(([label, description]) => <button key={label} disabled title="Requires authoritative backend settings"><span><strong>{label}</strong><small>{description}</small></span><i /><em className="backend-required-chip">BACKEND</em></button>)}</section>
        <section className="wallet-control-hub glass-surface"><header><h2>Payment Controls</h2><Repeat2 size={19} /></header><button className="security-link" onClick={() => navigate('/wallet/controls')}><Repeat2 size={19} /><span><strong>Subscriptions & Resolution</strong><small>Recurring authorizations, reviews, disputes and payment-source locks</small></span></button><button className="security-link" onClick={() => navigate('/guardian/money-map')}><ListTree size={19} /><span><strong>Money Map</strong><small>Guardian category → merchant → transaction drill-down</small></span></button><button onClick={() => navigate('/wallet/controls')}>Open Control Center</button></section>
        <section className="security-center glass-surface"><header><h2>Security Center</h2><ShieldCheck size={19} /></header><button className="security-link" onClick={() => navigate('/settings?tab=security')}><LockKeyhole size={19} /><span><strong>Security & Login</strong><small>Backend-managed credentials and verification</small></span></button><button className="security-link" onClick={() => navigate('/settings?tab=security')}><CreditCard size={19} /><span><strong>Active Sessions</strong><small>Review server-reported devices</small></span></button><button onClick={() => navigate('/settings?tab=security')}>Review Security Settings</button></section>
      </aside>
    </div>
  );
}
