import { useMemo, useState } from 'react';
import {
  AlertTriangle, CalendarDays, CheckCircle2, CircleDollarSign, ContactRound,
  PiggyBank, Plus, ShieldCheck, Sparkles, Target, Trash2, TrendingDown,
  Users, WalletCards,
} from 'lucide-react';
import { useServerStore } from '@/stores/serverStore';
import { useBudgetPlanStore } from '@/stores/budgetPlanStore';
import { useMoney } from '@/hooks/useMoney';
import { isOutgoingTransaction } from '@/lib/transactionPresentation';
import WalletAIChat from '@/components/WalletAIChat.jsx';
import FXConverter from '@/components/FXConverter.jsx';
import BackendStatePanel from '@/components/states/BackendStatePanel';
import DemoBadge from '@/components/states/DemoBadge';

const daysUntil = (iso) => {
  if (!iso) return null;
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return null;
  return Math.max(0, Math.ceil((target.getTime() - Date.now()) / 86400000));
};

function Metric({ icon: Icon, label, value, detail, tone = 'blue' }) {
  return <section className={`buddy-metric buddy-tone-${tone} glass-surface`}><span className="buddy-metric-icon"><Icon size={20} /></span><div><small>{label}</small><strong>{value}</strong><span>{detail}</span></div></section>;
}

function ProgressBar({ value, warning = false }) {
  const safe = Math.max(0, Math.min(100, Number(value) || 0));
  return <div className={`buddy-progress ${warning ? 'warning' : ''}`}><span style={{ width: `${safe}%` }} /></div>;
}

function LocalPlanTag() {
  return <span className="buddy-kicker"><ShieldCheck size={14} /> LOCAL PLAN · NOT WALLET FUNDS</span>;
}

export default function WalletAIView() {
  const walletResource = useServerStore((state) => state.wallet);
  const transactionsResource = useServerStore((state) => state.transactions);
  const goalsResource = useServerStore((state) => state.goals);
  const demoMode = useServerStore((state) => state.demoMode);
  const retry = useServerStore((state) => state.refreshFinancialState);
  const categories = useBudgetPlanStore((state) => state.categories);
  const contacts = useBudgetPlanStore((state) => state.contacts);
  const setCategoryLimit = useBudgetPlanStore((state) => state.setCategoryLimit);
  const addContact = useBudgetPlanStore((state) => state.addContact);
  const removeContact = useBudgetPlanStore((state) => state.removeContact);
  const { currency, formatMinor, formatMinorNative, minorToMajor } = useMoney();
  const [contactDraft, setContactDraft] = useState({ name: '', target: '', dueDate: '' });

  const wallet = walletResource.data;
  const transactions = transactionsResource.data ?? [];
  const goals = goalsResource.data ?? [];

  const spentByCategory = useMemo(() => {
    const map = new Map();
    for (const tx of transactions) {
      if (!isOutgoingTransaction(tx) || tx.status === 'failed' || tx.status === 'cancelled') continue;
      const key = String(tx.category || 'other').toLowerCase();
      const current = map.get(key) ?? { amountMinor: 0, currency: tx.currency };
      if (current.currency === tx.currency) current.amountMinor += Math.abs(tx.amountMinor);
      map.set(key, current);
    }
    return map;
  }, [transactions]);

  const totalAssignedDisplay = categories.reduce((sum, item) => {
    if (item.currency !== currency) return sum;
    return sum + item.limitMinor;
  }, 0);

  const walletAvailable = wallet ? wallet.availableBalanceMinor : null;
  const walletCurrency = wallet?.currency ?? 'USD';
  const outboundCount = transactions.filter(isOutgoingTransaction).length;
  const fundedGoals = goals.filter((goal) => goal.savedAmountMinor > 0).length;

  const createContact = (event) => {
    event.preventDefault();
    const amount = Number(String(contactDraft.target).replaceAll(',', ''));
    addContact({ name: contactDraft.name, amountMajor: amount, currency, dueDate: contactDraft.dueDate });
    if (contactDraft.name.trim() && Number.isFinite(amount) && amount > 0) setContactDraft({ name: '', target: '', dueDate: '' });
  };

  return (
    <div className="budget-buddy-page page-enter">
      <section className="buddy-hero glass-surface">
        <div className="buddy-hero-copy">
          <span className="buddy-kicker"><Sparkles size={14} /> WALLET AI · GUARDIAN INTELLIGENCE</span>
          <h1>Ask, analyze and plan without giving local intelligence control of money.</h1>
          <p>Wallet AI combines local Guardian intelligence with optional planning tools. Balances, transactions and Goal Vault values remain authoritative WALLET server data.</p>
          <div className="buddy-hero-badges"><span><ShieldCheck size={15} /> Server-authoritative funds</span><span><CheckCircle2 size={15} /> Display currency: {currency}</span></div>
        </div>
        <div className="buddy-cash-orbit">
          <span>Available wallet balance</span>
          <strong>{wallet ? formatMinor(wallet.availableBalanceMinor, wallet.currency) : 'Unavailable'}</strong>
          <small>{demoMode ? 'DEMO fixture · not genuine money.' : 'Never created or modified by Wallet AI.'}</small>
        </div>
        <DemoBadge />
      </section>

      <div className="buddy-metrics-grid">
        <Metric icon={WalletCards} label="Available balance" value={walletAvailable === null ? 'Unavailable' : formatMinor(walletAvailable, walletCurrency)} detail="Authoritative backend value" />
        <Metric icon={CircleDollarSign} label="Local plan assigned" value={totalAssignedDisplay ? formatMinorNative(totalAssignedDisplay, currency) : formatMinorNative(0, currency)} detail="Planning only · not reserved funds" tone="green" />
        <Metric icon={TrendingDown} label="Loaded outgoing records" value={String(outboundCount)} detail="From server transaction data" tone="orange" />
        <Metric icon={PiggyBank} label="Goal Vaults with savings" value={`${fundedGoals}/${goals.length}`} detail="Backend goal balances only" tone="purple" />
      </div>

      <WalletAIChat compact title="Wallet AI" subtitle="Natural-language access to Guardian · deterministic totals · server-authoritative money" />

      <div className="buddy-main-grid">
        <section className="buddy-panel buddy-plan-panel glass-surface">
          <header className="buddy-panel-head"><div><LocalPlanTag /><h2>Budget allocation planner</h2></div><CircleDollarSign size={24} /></header>
          <div className="buddy-inline-warning"><AlertTriangle size={17} /> These category limits are UI planning preferences. They do not move, reserve, mint, or authorize money.</div>
          <div className="buddy-category-list">
            {categories.map((item) => {
              const matched = [...spentByCategory.entries()].filter(([key]) => key.includes(item.match) || item.match.includes(key)).map(([, value]) => value);
              const sameCurrencySpent = matched.filter((value) => value.currency === item.currency).reduce((sum, value) => sum + value.amountMinor, 0);
              const percent = item.limitMinor > 0 ? sameCurrencySpent / item.limitMinor * 100 : 0;
              const over = item.limitMinor > 0 && sameCurrencySpent > item.limitMinor;
              return <article className="buddy-category" key={item.id}>
                <div className="buddy-category-top">
                  <span className="buddy-category-dot" style={{ '--dot': item.color }} />
                  <div><strong>{item.name}</strong><small>{transactionsResource.data ? `${formatMinorNative(sameCurrencySpent, item.currency)} loaded spend` : 'Transaction data unavailable'}</small></div>
                  <label><span>Local limit · {currency}</span><input inputMode="decimal" key={`${item.id}-${currency}`} defaultValue={item.currency === currency ? minorToMajor(item.limitMinor, currency).toFixed(currency === 'JPY' ? 0 : 2) : '0.00'} onBlur={(event) => setCategoryLimit(item.id, Math.max(0, Number(event.target.value) || 0), currency)} /></label>
                </div>
                <ProgressBar value={percent} warning={over} />
                <footer><span>{item.limitMinor > 0 ? `${Math.min(100, Math.round(percent))}% of local plan` : 'No local limit assigned'}</span><span className={over ? 'danger-text' : ''}>{over ? 'Plan threshold exceeded' : 'Planning threshold only'}</span></footer>
              </article>;
            })}
          </div>
        </section>

        <aside className="buddy-side-stack">
          <FXConverter compact initialFrom="USD" initialTo={currency === 'USD' ? 'INR' : currency} />
          <section className="buddy-panel buddy-health-panel glass-surface">
            <header className="buddy-panel-head"><div><span className="buddy-kicker">CONNECTION TRUTH</span><h2>Financial data status</h2></div><ShieldCheck size={24} /></header>
            <div className="buddy-health-copy"><strong>{walletResource.status === 'success' ? 'Wallet connected' : 'Wallet unavailable'}</strong><span>{walletResource.status === 'success' ? `Updated ${new Date(wallet.updatedAt).toLocaleString()}` : 'No balance is substituted while the backend is unavailable.'}</span></div>
            {walletResource.status !== 'success' && walletResource.status !== 'empty' && <BackendStatePanel compact status={walletResource.status} title="Wallet data unavailable" message={walletResource.error || 'WALLET is waiting for its backend.'} onRetry={() => void retry()} />}
          </section>
        </aside>
      </div>

      <section className="buddy-panel buddy-goals-panel glass-surface">
        <header className="buddy-panel-head"><div><span className="buddy-kicker"><Target size={14} /> SERVER GOAL VAULTS</span><h2>Future goals</h2></div><PiggyBank size={24} /></header>
        {goalsResource.status === 'loading' || goalsResource.status === 'error' || goalsResource.status === 'offline' || goalsResource.status === 'idle'
          ? <BackendStatePanel status={goalsResource.status} title="Goal Vault data unavailable" message={goalsResource.error || 'Goal balances will appear when provided by WALLET backend.'} onRetry={() => void retry()} />
          : goals.length === 0 ? <div className="buddy-empty"><PiggyBank size={22} /><strong>No Goal Vaults</strong><span>The backend has not returned any goals.</span></div>
            : <div className="buddy-goal-grid">{goals.map((goal) => {
              const progress = Math.min(100, goal.targetAmountMinor > 0 ? goal.savedAmountMinor / goal.targetAmountMinor * 100 : 0);
              const days = daysUntil(goal.targetDate);
              const remaining = Math.max(0, goal.targetAmountMinor - goal.savedAmountMinor);
              const monthly = days === null ? null : Math.round(remaining / Math.max(1, days / 30.4375));
              return <article className="buddy-goal-card" key={goal.id}><div className="buddy-goal-icon"><PiggyBank size={22} /></div><div className="buddy-goal-title"><strong>{goal.name}</strong><span>{formatMinor(goal.savedAmountMinor, goal.currency)} / {formatMinor(goal.targetAmountMinor, goal.currency)}</span></div><ProgressBar value={progress} /><div className="buddy-goal-needed"><span>Backend status</span><strong>{goal.status?.replaceAll('_', ' ') || 'Not supplied'}</strong></div>{goal.targetDate && <div className="buddy-goal-needed"><span>Target date</span><strong>{new Date(goal.targetDate).toLocaleDateString()}</strong></div>}{monthly !== null && <div className="buddy-goal-needed"><span>Planning estimate / month</span><strong>{formatMinor(monthly, goal.currency)}</strong></div>}<button disabled title="Goal funding requires authoritative backend payment/transfer support">Funding requires backend</button></article>;
            })}</div>}
      </section>

      <section className="buddy-panel buddy-people-panel glass-surface">
        <header className="buddy-panel-head"><div><LocalPlanTag /><h2>People & future target planner</h2></div><Users size={24} /></header>
        <p className="buddy-section-copy">Contact targets are private planning notes only. They are not recipients, accounts, transfers, balances, or reserved money.</p>
        <form className="buddy-contact-form" onSubmit={createContact}><label><span>Name</span><input value={contactDraft.name} onChange={(event) => setContactDraft((current) => ({ ...current, name: event.target.value }))} placeholder="Planning contact" /></label><label><span>Target ({currency})</span><input inputMode="decimal" value={contactDraft.target} onChange={(event) => setContactDraft((current) => ({ ...current, target: event.target.value.replace(/[^0-9.,]/g, '') }))} placeholder="0.00" /></label><label><span>Target date</span><input type="date" value={contactDraft.dueDate} onChange={(event) => setContactDraft((current) => ({ ...current, dueDate: event.target.value }))} /></label><button type="submit"><Plus size={17} />Add plan</button></form>
        <div className="buddy-contact-grid">{contacts.length === 0 ? <div className="buddy-empty"><ContactRound size={22} /><strong>No local contact plans</strong><span>Add a planning target if useful.</span></div> : contacts.map((contact) => <article key={contact.id}><span className="buddy-contact-avatar">{contact.name.slice(0, 1).toUpperCase()}</span><div><strong>{contact.name}</strong><small>Target {formatMinorNative(contact.targetMinor, contact.currency)}{contact.dueDate ? ` · ${new Date(`${contact.dueDate}T12:00:00`).toLocaleDateString()}` : ''}</small><em>PLANNING ONLY</em></div><button aria-label={`Remove ${contact.name}`} onClick={() => removeContact(contact.id)}><Trash2 size={16} /></button></article>)}</div>
      </section>
    </div>
  );
}
