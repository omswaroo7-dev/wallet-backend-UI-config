import { Activity, Archive, Bot, BrainCircuit, Camera, Cpu, CreditCard, Goal, Grid3X3, ListTree, LockKeyhole, Palette, ReceiptText, Repeat2, Send, Settings, ShieldCheck, WalletCards } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const groups = [
  {
    title: 'Core WALLET',
    description: 'Every primary surface in one place.',
    items: [
      ['/dashboard', 'Home', 'Dashboard, needs-attention and payment-health overview', Grid3X3],
      ['/activity', 'Activity', 'Transactions, recovery radar, refunds, evidence and receipts', Activity],
      ['/transfer/send', 'Send & Request', 'Prepare payments and requests through trusted WALLET flows', Send],
      ['/savings', 'Goal Vaults', 'Savings goals and progress', Goal],
      ['/wallet', 'Wallet', 'Balances, cards, banks, FX and payment controls', WalletCards],
    ],
  },
  {
    title: 'Intelligence',
    description: 'Local-first Guardian and Wallet AI surfaces.',
    items: [
      ['/wallet-ai', 'Wallet AI', 'Session-only local assistant and guarded action surface', Bot],
      ['/guardian', 'Guardian', 'Merchant intelligence, monitoring and spending analysis', BrainCircuit],
      ['/guardian/money-map', 'Money Map', 'Category → merchant → transaction drill-down', ListTree],
      ['/guardian/ai-spending', 'AI & Cloud Spending', 'Monthly company comparison and spending graphs', ReceiptText],
      ['/guardian/archives', 'Monthly Archives', 'Consent-based offline receipt archive history', Archive],
    ],
  },
  {
    title: 'Controls & Recovery',
    description: 'Recurring payments, disputes, support and business controls.',
    items: [
      ['/wallet/controls', 'Payment Control Center', 'AutoPay calendar, subscriptions, mandates, reviews and disputes', Repeat2],
      ['/wallet/experience?tab=support', 'Support Center', 'Cases, evidence and escalation continuity', ShieldCheck],
      ['/wallet/experience?tab=business', 'Business Center', 'Subscription analytics, reports and payment links', CreditCard],
      ['/wallet/experience?tab=developer', 'Developer Center', 'API credentials, webhooks and operational logs', LockKeyhole],
      ['/wallet/experience?tab=connections', 'Connections', 'External wallet quotes, bank linking and trusted auth capabilities', WalletCards],
    ],
  },
  {
    title: 'Local Settings',
    description: 'Host-side features available without creating duplicate top-level pages.',
    items: [
      ['/settings?tab=autopay', 'Background & AutoPay', 'Local scheduler, background mode and Windows startup controls', Repeat2],
      ['/settings?tab=model', 'Wallet AI Model', 'GGUF status, validation and safe model replacement', Cpu],
      ['/settings?tab=theme', 'Theme & Interface', 'Saved custom themes and interface preferences', Palette],
      ['/settings?tab=privacy', 'Privacy & Guardian', 'Research, analytics and local-data controls', ShieldCheck],
      ['/settings?tab=security', 'Security & Login', 'Trusted authentication and active sessions', LockKeyhole],
      ['/settings?tab=payments', 'Payments & Money', 'Payment methods and money preferences', CreditCard],
      ['/settings?tab=personal', 'Profile & Camera', 'Profile information and local camera photo capture', Camera],
      ['/settings', 'Settings', 'Open the complete settings workspace', Settings],
    ],
  },
];

export default function WorkspaceHubView() {
  const navigate = useNavigate();
  return <div className="workspace-hub-page page-enter fintech-page">
    <header className="fintech-page-head workspace-hub-head">
      <div><span className="fintech-eyebrow"><Grid3X3 size={14}/> WALLET WORKSPACE</span><h1>Every WALLET interface</h1><p>One map for the host-side UI we built: payments, Guardian, Wallet AI, recovery, AutoPay, archives, model controls and settings. Unconfigured server features remain truthful instead of being simulated.</p></div>
      <button type="button" onClick={() => navigate('/dashboard')}>Back to Home</button>
    </header>
    <div className="workspace-hub-groups">{groups.map((group) => <section className="workspace-hub-group glass-surface" key={group.title}>
      <header><div><small>WORKSPACE GROUP</small><h2>{group.title}</h2><p>{group.description}</p></div></header>
      <div className="workspace-hub-grid">{group.items.map(([to, label, description, Icon]) => <button type="button" key={`${to}-${label}`} onClick={() => navigate(to)}>
        <span className="workspace-hub-icon"><Icon size={20}/></span><span><strong>{label}</strong><small>{description}</small></span><em>Open →</em>
      </button>)}</div>
    </section>)}</div>
  </div>;
}
