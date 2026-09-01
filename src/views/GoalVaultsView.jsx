import { Building2, MoreVertical, Plane, Plus, ShieldCheck } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { useServerStore } from '@/stores/serverStore';
import { useMoney } from '@/hooks/useMoney';
import { dismissTransientUi, useAnimatedPresence, useTransientDismiss } from '@/hooks/useAutoDismiss.js';
import BackendStatePanel from '@/components/states/BackendStatePanel';
import DemoBadge from '@/components/states/DemoBadge';

function ProgressRing({ percent, label }) {
  const safe = Math.max(0, Math.min(100, Number(percent) || 0));
  return <div className="vault-ring-svg"><svg viewBox="0 0 120 120" role="img" aria-label={`${Math.round(safe)} percent complete`}><circle className="vault-ring-track" cx="60" cy="60" r="52" pathLength="100" /><circle className="vault-ring-value" cx="60" cy="60" r="52" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - safe} /></svg><div><strong>{Math.round(safe)}<small>%</small></strong><span>{label}</span></div></div>;
}

export default function GoalVaultsView() {
  const goalsResource = useServerStore((state) => state.goals);
  const walletResource = useServerStore((state) => state.wallet);
  const createGoal = useServerStore((state) => state.createGoal);
  const updateGoal = useServerStore((state) => state.updateGoal);
  const retry = useServerStore((state) => state.retry);
  const demoMode = useServerStore((state) => state.demoMode);
  const goals = goalsResource.data || [];
  const wallet = walletResource.data;
  const goalCurrency = wallet?.currency || '';
  const { formatMinor, majorToMinor } = useMoney();
  const [showNew, setShowNew] = useState(false);
  const [draft, setDraft] = useState({ name: '', target: '' });
  const [message, setMessage] = useState('');
  const newVaultRef = useRef(null);
  const closeNewVault = useCallback(() => { setShowNew(false); setDraft({ name: '', target: '' }); setMessage(''); }, []);
  const vaultPresence = useAnimatedPresence(showNew, 260);
  useTransientDismiss({ open: showNew, onDismiss: closeNewVault, containerRef: newVaultRef, closeOnOutside: true, closeOnEscape: true, closeOnWindowBlur: false });
  const icons = { plane: Plane, shield: ShieldCheck, building: Building2 };

  const create = async (event) => {
    event.preventDefault();
    const targetDisplay = Number(draft.target);
    if (!draft.name.trim() || !Number.isFinite(targetDisplay) || targetDisplay <= 0) return setMessage('Enter a goal name and amount greater than zero.');
    if (demoMode) return setMessage('DEMO / PREVIEW MODE does not create real Goal Vaults.');
    if (!goalCurrency) return setMessage('Wallet currency is unavailable. The backend must supply it before creating a Goal Vault.');
    const ok = await createGoal({ name: draft.name.trim(), targetAmountMinor: majorToMinor(targetDisplay, goalCurrency), currency: goalCurrency });
    if (!ok) return setMessage('The backend did not create this Goal Vault. Nothing was added locally.');
    closeNewVault();
  };

  const toggleAutomation = async (goal) => {
    if (demoMode) return setMessage('DEMO / PREVIEW MODE cannot change goal automation.');
    await updateGoal(goal.id, { automationEnabled: !goal.automationEnabled });
  };

  return <div className="vault-page page-enter">
    <header className="vault-page-head"><div><h1>Goal Vaults</h1><p>Targets and saved balances come from the authoritative WALLET service. <DemoBadge /></p></div><button onClick={() => { if (!showNew) dismissTransientUi('open-new-vault'); setShowNew((value) => !value); }}><Plus size={17} /> ADD NEW VAULT</button></header>
    {vaultPresence.present && <form ref={newVaultRef} className="vault-new-form glass-surface transient-inline-panel" data-state={vaultPresence.phase} onSubmit={create}><label><span>Vault name</span><input autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="New goal" /></label><label><span>Target · {goalCurrency || 'backend currency'}</span><input type="number" min="0" step="0.01" value={draft.target} onChange={(event) => setDraft({ ...draft, target: event.target.value })} placeholder="10000" /></label><div className="vault-new-actions"><button type="button" onClick={closeNewVault}>Cancel</button><button type="submit" disabled={!goalCurrency || demoMode}>Request Vault Creation</button></div>{message && <p className="settings-error">{message}</p>}<small className="server-authority-note">The frontend never increases saved balances or creates a vault without a server response. Goal currency comes from the backend wallet, never from the display-currency preference.</small></form>}
    {goalsResource.status === 'success' || goalsResource.status === 'empty' ? <div className="vault-grid">{goals.map((goal) => {
      const pct = goal.targetAmountMinor > 0 ? Math.min(100, (goal.savedAmountMinor / goal.targetAmountMinor) * 100) : 0;
      const Icon = icons[goal.icon] || Building2;
      const statusLabel = goal.status ? goal.status.replaceAll('_', ' ') : 'Server status unavailable';
      return <article className="vault-card glass-surface" key={goal.id}><header><div><span><Icon size={18} />{goal.category || 'GOAL'}</span><h2>{goal.name}</h2></div><button aria-label={`${goal.name} options`}><MoreVertical size={21} /></button></header><ProgressRing percent={pct} label={`⌁ ${statusLabel}`} /><div className="vault-values"><div><small>Saved</small><strong>{formatMinor(goal.savedAmountMinor, goal.currency)}</strong></div><div><small>Goal</small><span>{formatMinor(goal.targetAmountMinor, goal.currency)}</span></div></div><button className="vault-automation" onClick={() => void toggleAutomation(goal)} disabled={demoMode}><span className="automation-icon">◉</span><span>{goal.automationLabel || 'Automation managed by backend'}</span><i className={goal.automationEnabled ? 'on' : ''} /></button></article>;
    })}{!goals.length && <BackendStatePanel status="empty" title="No Goal Vaults" message="The backend returned no goals for this wallet." />}</div> : <BackendStatePanel status={goalsResource.status} title="Goal Vaults unavailable" message={goalsResource.error || 'WALLET will not substitute local goal balances.'} onRetry={() => void retry()} />}
  </div>;
}
