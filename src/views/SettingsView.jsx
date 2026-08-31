import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BrainCircuit, Check, Cpu, CreditCard, KeyRound, LockKeyhole, MonitorSmartphone, Palette, Repeat2, Search, ShieldCheck, UserRound, WalletCards, Type } from 'lucide-react';
import { useServerStore } from '@/stores/serverStore';
import { useUiStore } from '@/stores/uiStore';
import { SUPPORTED_CURRENCIES } from '@/lib/currencyEngine.js';
import { dismissTransientUi, useAnimatedPresence, useTransientDismiss } from '@/hooks/useAutoDismiss.js';
import BackendStatePanel from '@/components/states/BackendStatePanel';
import DemoBadge from '@/components/states/DemoBadge';
import ThemeManager from '@/components/ThemeManager.jsx';
import TypographyManager from '@/components/TypographyManager.jsx';
import { getThemeDisplayName } from '@/themes/themeModel';
import WalletModelSettings from '@/components/WalletModelSettings.jsx';
import AutoPaySettings from '@/components/AutoPaySettings.jsx';
import { useGuardianStore } from '@/stores/guardianStore';
import { experienceApi } from '@/api/experience.api';

const tabs = [
  { id: 'personal', label: 'Personal Information', icon: UserRound },
  { id: 'security', label: 'Security & Login', icon: ShieldCheck },
  { id: 'payments', label: 'Payments & Money', icon: WalletCards },
  { id: 'autopay', label: 'Background & AutoPay', icon: Repeat2 },
  { id: 'privacy', label: 'Privacy & Guardian', icon: BrainCircuit },
  { id: 'model', label: 'Wallet AI Model', icon: Cpu },
  { id: 'typography', label: 'Fonts & Typography', icon: Type },
  { id: 'theme', label: 'Theme & Interface', icon: Palette },
];

function ServerRequiredCard({ title, description }) {
  return <article className="settings-money-card"><div className="settings-card-heading"><strong>{title}</strong><LockKeyhole size={18} /></div><p>{description}</p><button type="button" disabled>Backend integration required</button></article>;
}

export default function SettingsView() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const validTab = tabs.some((tab) => tab.id === requestedTab) ? requestedTab : 'personal';
  const [activeTab, setActiveTab] = useState(validTab);
  const userResource = useServerStore((state) => state.user);
  const cardsResource = useServerStore((state) => state.cards);
  const banksResource = useServerStore((state) => state.banks);
  const sessionsResource = useServerStore((state) => state.sessions);
  const demoMode = useServerStore((state) => state.demoMode);
  const runtimeMode = useServerStore((state) => state.runtimeMode);
  const previewMode = runtimeMode === 'ui_preview';
  const serverMutationBlocked = demoMode || previewMode;
  const updateUser = useServerStore((state) => state.updateUser);
  const revokeSession = useServerStore((state) => state.revokeSession);
  const retry = useServerStore((state) => state.refreshFinancialState);
  const theme = useUiStore((state) => state.theme);
  const fx = useUiStore((state) => state.fx);
  const displayCurrency = useUiStore((state) => state.displayCurrency);
  const setCurrency = useUiStore((state) => state.setCurrency);
  const guardianResearchEnabled = useUiStore((state) => state.guardianResearchEnabled);
  const setGuardianResearchEnabled = useUiStore((state) => state.setGuardianResearchEnabled);
  const privacy = useUiStore((state) => state.privacy); const updatePrivacy = useUiStore((state) => state.updatePrivacy);
  const clearGuardianLocal = useGuardianStore((state) => state.clearLocalIntelligence); const guardianWalletId = useGuardianStore((state) => state.walletId);

  const [personalForm, setPersonalForm] = useState({ name: '', legalName: '', email: '', mobile: '', address: '', timezone: '' });
  const [personalMessage, setPersonalMessage] = useState('');
  const [pinModal, setPinModal] = useState(false);
  const pinModalRef = useRef(null);
  const closePinModal = useCallback(() => setPinModal(false), []);
  const pinPresence = useAnimatedPresence(pinModal, 280);
  useTransientDismiss({ open: pinModal, onDismiss: closePinModal, containerRef: pinModalRef, closeOnOutside: true, closeOnEscape: true, closeOnWindowBlur: false });
  const [currencySearch, setCurrencySearch] = useState(''); const [privacyMessage, setPrivacyMessage] = useState('');

  useEffect(() => setActiveTab(validTab), [validTab]);
  useEffect(() => {
    const user = userResource.data;
    if (!user) return;
    setPersonalForm({ name: user.name || '', legalName: user.legalName || '', email: user.email || '', mobile: user.mobile || '', address: user.address || '', timezone: user.timezone || '' });
  }, [userResource.data]);

  const visibleCurrencies = useMemo(() => {
    const needle = currencySearch.trim().toLowerCase();
    return needle ? SUPPORTED_CURRENCIES.filter((item) => item.code.toLowerCase().includes(needle) || item.name.toLowerCase().includes(needle) || item.symbol.toLowerCase().includes(needle)) : SUPPORTED_CURRENCIES;
  }, [currencySearch]);
  const currencyRateAvailable = (code) => code === 'USD' || (Number.isFinite(Number(fx.rates?.[code])) && Number(fx.rates[code]) > 0);
  const activeThemeName = useMemo(() => getThemeDisplayName(theme), [theme]);
  const switchTab = (tab) => { setActiveTab(tab); setSearchParams({ tab }); dismissTransientUi('settings-tab'); };

  const savePersonal = async (event) => {
    event.preventDefault();
    if (!userResource.data) { setPersonalMessage('Account data is unavailable.'); return; }
    if (serverMutationBlocked) { setPersonalMessage(previewMode ? 'Profile updates are unavailable in UI Preview.' : 'Profile updates are disabled in DEMO mode.'); return; }
    setPersonalMessage('Saving through WALLET servers…');
    const ok = await updateUser(personalForm);
    setPersonalMessage(ok ? 'Personal information updated by WALLET servers.' : useServerStore.getState().user.error || 'Profile update failed.');
  };


  return <div className="settings-view">
    <header className="settings-view-head"><div><span>ACCOUNT CONTROL CENTER</span><h1>Settings</h1><p>UI preferences remain local. Account, security and payment settings are backend-authoritative and never simulated as successful.</p></div><div className="settings-active-theme"><Palette size={18} /><span><small>ACTIVE INTERFACE</small><strong>{activeThemeName}</strong></span></div><DemoBadge /></header>
    <div className="settings-layout">
      <aside className="settings-tabs" aria-label="Settings categories">{tabs.map(({ id, label, icon: Icon }) => <button key={id} className={activeTab === id ? 'active' : ''} onClick={() => switchTab(id)}><Icon size={18} /><span>{label}</span></button>)}</aside>
      <section className="settings-content-panel">
        {activeTab === 'personal' && <div className="settings-section">
          <div className="settings-section-title"><UserRound size={22} /><div><h2>Personal Information</h2><p>Loaded from and saved through the future authoritative WALLET account service.</p></div></div>
          {!userResource.data ? <BackendStatePanel status={userResource.status} title="Account information unavailable" message={userResource.error || 'Authenticate with a configured WALLET backend to load account data.'} onRetry={() => void retry()} /> : <form onSubmit={(event) => void savePersonal(event)}><div className="settings-form-grid">
            <label><span>Display Name</span><input value={personalForm.name} onChange={(event) => setPersonalForm({ ...personalForm, name: event.target.value })} /></label>
            <label><span>Full Legal Name</span><input value={personalForm.legalName} onChange={(event) => setPersonalForm({ ...personalForm, legalName: event.target.value })} /></label>
            <label><span>Email Address</span><input type="email" value={personalForm.email} onChange={(event) => setPersonalForm({ ...personalForm, email: event.target.value })} /></label>
            <label><span>Phone Number</span><input value={personalForm.mobile} onChange={(event) => setPersonalForm({ ...personalForm, mobile: event.target.value })} /></label>
            <label className="wide"><span>Mailing Address</span><textarea rows="3" value={personalForm.address} onChange={(event) => setPersonalForm({ ...personalForm, address: event.target.value })} /></label>
            <label><span>Timezone</span><input value={personalForm.timezone} onChange={(event) => setPersonalForm({ ...personalForm, timezone: event.target.value })} placeholder="e.g. Asia/Kolkata" /></label>
            <label><span>Account ID</span><input value={userResource.data.accountId} readOnly /></label><label><span>Wallet ID</span><input value={userResource.data.walletId} readOnly /></label>
          </div><button className="settings-primary" type="submit" disabled={serverMutationBlocked || userResource.status === 'loading'}>Save securely</button>{personalMessage && <p className={personalMessage.includes('updated') ? 'settings-success' : 'settings-error'}>{personalMessage}</p>}</form>}
        </div>}

        {activeTab === 'security' && <div className="settings-section">
          <div className="settings-section-title"><ShieldCheck size={22} /><div><h2>Security & Login</h2><p>Security actions cannot be faked in the frontend. These surfaces are ready for future authentication APIs.</p></div></div>
          <div className="settings-security-grid">
            <article><KeyRound size={20} /><div><strong>Change PIN</strong><small>Requires authenticated backend credential verification.</small></div><button onClick={() => { dismissTransientUi('open-pin'); setPinModal(true); }}>Open</button></article>
            <article><LockKeyhole size={20} /><div><strong>Password Update</strong><small>BACKEND_CONTRACT_PREPARED · no local password accepted.</small></div><button disabled>Requires server</button></article>
            <article><ShieldCheck size={20} /><div><strong>Two-Factor Authentication</strong><small>Email/phone/authenticator enrollment will be backend-controlled.</small></div><button disabled>Requires server</button></article>
            <article><MonitorSmartphone size={20} /><div><strong>Windows Hello / Biometrics</strong><small>Trusted OS authentication may return AUTHORIZED or DENIED only. Wallet AI never receives biometric material.</small></div><button disabled>Capability supplied by trust layer</button></article>
            <article><KeyRound size={20} /><div><strong>Passkey</strong><small>Prepared for backend/OS passkey capability discovery. No private key material enters the renderer or Wallet AI.</small></div><button disabled>Capability supplied by trust layer</button></article>
          </div>
          <div className="settings-sessions"><header><div><MonitorSmartphone size={20} /><span><strong>Active Device Sessions</strong><small>Server-authoritative session list.</small></span></div></header>{!sessionsResource.data ? <BackendStatePanel compact status={sessionsResource.status} title="Sessions unavailable" message={sessionsResource.error || 'The backend has not supplied session data.'} /> : sessionsResource.data.map((session) => <article key={session.id}><span className="session-icon"><MonitorSmartphone size={18} /></span><div><strong>{session.device}{session.current ? ' · This device' : ''}</strong><small>{session.location || 'Location unavailable'}{session.lastActiveAt ? ` · ${new Date(session.lastActiveAt).toLocaleString()}` : ''}</small></div>{session.current ? <em>Current</em> : <button disabled={serverMutationBlocked} onClick={() => void revokeSession(session.id)}>Revoke Device</button>}</article>)}</div>
        </div>}

        {activeTab === 'payments' && <div className="settings-section">
          <div className="settings-section-title"><WalletCards size={22} /><div><h2>Payments & Money</h2><p>Payment configuration is displayed truthfully. Only display currency is local UI state.</p></div></div>
          <ServerRequiredCard title="Automatic Transfers / Direct Deposit" description="Configuration will be created and enforced by WALLET servers. No local scheduler or simulated transfer runs here." />
          <article className="settings-money-card"><div className="settings-card-heading"><strong>Preferred Payment Method</strong><CreditCard size={20} /></div>{cardsResource.data ? <div className="settings-payment-picker">{cardsResource.data.map((card) => <button key={card.id} type="button" disabled><span><CreditCard size={18} /></span><div><strong>{card.label}</strong><small>•••• {card.last4}{card.preferred ? ' · Backend preferred' : ''}</small></div>{card.preferred && <Check size={16} />}</button>)}</div> : <BackendStatePanel compact status={cardsResource.status} title="Cards unavailable" message={cardsResource.error || 'No backend card data loaded.'} />}</article>
          <article className="settings-money-card"><div className="settings-card-heading"><strong>Linked Bank Accounts</strong><WalletCards size={20} /></div>{banksResource.data ? <div className="settings-payment-picker">{banksResource.data.map((bank) => <button key={bank.id} type="button" disabled><div><strong>{bank.name}</strong><small>{bank.type} · •••• {bank.last4} · {bank.status}</small></div></button>)}</div> : <BackendStatePanel compact status={banksResource.status} title="Banks unavailable" message={banksResource.error || 'No backend bank data loaded.'} />}</article>
          <article className="settings-money-card"><div className="settings-card-heading"><strong>Display Currency & Reference FX</strong><WalletCards size={20} /></div><p>Changing this preference changes presentation only. It never rewrites server balances, ledger currency, ownership, or settlement.</p><div className="settings-currency-catalog"><label className="settings-currency-search"><Search size={15} /><input value={currencySearch} onChange={(event) => setCurrencySearch(event.target.value)} placeholder="Search 153 currencies by name, code, or symbol…" /></label><div className="settings-currency-grid full-catalog">{visibleCurrencies.map((item) => { const available = currencyRateAvailable(item.code); return <button key={item.code} type="button" disabled={!available} className={displayCurrency === item.code ? 'active' : ''} onClick={() => available && setCurrency(item.code)}><strong>{item.symbol} {item.code}</strong><small>{item.name}{available ? '' : ' · rate unavailable'}</small></button>; })}</div><div className="currency-coverage-note"><span>{fx.coverageCount || 0}/{SUPPORTED_CURRENCIES.length} currencies currently have usable reference rates.</span><span>{fx.attribution || fx.source}</span></div></div></article>
        </div>}


        {activeTab === 'autopay' && <div className="settings-section"><div className="settings-section-title"><Repeat2 size={22} /><div><h2>Background & AutoPay</h2><p>Local scheduling with backend-scoped recurring authorization. WALLET never stores your PIN/password for future payments.</p></div></div><AutoPaySettings /></div>}

        {activeTab === 'privacy' && <div className="settings-section">
          <div className="settings-section-title"><BrainCircuit size={22} /><div><h2>Privacy</h2><p>Optional personalization and diagnostics default off. Required security/fraud telemetry, when a backend exists, is separate from these optional local preferences.</p></div></div>
          <article className="settings-money-card guardian-privacy-card"><div className="settings-card-heading"><strong>Guardian & merchant intelligence</strong><BrainCircuit size={20} /></div><label className="settings-privacy-toggle"><span><strong>Local merchant intelligence</strong><small>Allow local normalization, categorization and spending intelligence from authoritative transactions.</small></span><input type="checkbox" checked={privacy.merchantIntelligenceEnabled} onChange={(event) => updatePrivacy({ merchantIntelligenceEnabled: event.target.checked })} /></label><label className="settings-privacy-toggle"><span><strong>Guardian web research</strong><small>Unknown merchant research uses bounded public HTTPS requests. No PIN/password/auth tokens are sent.</small></span><input type="checkbox" checked={guardianResearchEnabled} onChange={(event) => setGuardianResearchEnabled(event.target.checked)} /></label></article>
          <article className="settings-money-card guardian-privacy-card"><div className="settings-card-heading"><strong>Optional data use</strong><ShieldCheck size={20} /></div>{[['personalizedRecommendations','Personalized recommendations'],['marketingCommunications','Marketing communications'],['optionalAnalytics','Optional analytics'],['crashDiagnostics','Crash diagnostics']].map(([key,label]) => <label className="settings-privacy-toggle" key={key}><span><strong>{label}</strong><small>Optional. This preference does not disable security-critical server logging required to protect accounts.</small></span><input type="checkbox" checked={privacy[key]} onChange={(event) => updatePrivacy({ [key]: event.target.checked })} /></label>)}</article>
          <article className="settings-money-card guardian-privacy-card"><div className="settings-card-heading"><strong>Privacy actions</strong><LockKeyhole size={20} /></div><div className="privacy-action-row"><button type="button" onClick={async () => { if (!window.confirm('Clear Guardian local intelligence for the current wallet? This removes current-wallet analysis and prunes only merchant-cache entries no longer referenced by any local wallet; server transactions are untouched.')) return; setPrivacyMessage('Clearing Guardian local intelligence…'); const ok = await clearGuardianLocal(guardianWalletId); setPrivacyMessage(ok ? 'Guardian local intelligence cleared.' : 'Guardian local intelligence could not be cleared.'); }}>Clear Guardian local intelligence</button><button type="button" onClick={() => { useUiStore.getState().clearAiChat(); setPrivacyMessage('Wallet AI conversation cleared from this session.'); }}>Clear Wallet AI conversation</button><button type="button" disabled={serverMutationBlocked} onClick={async () => { setPrivacyMessage('Requesting server data export…'); try { await experienceApi.requestDataExport(); setPrivacyMessage('Data export request accepted by WALLET servers.'); } catch (error) { setPrivacyMessage(error instanceof Error ? error.message : 'Data export service unavailable.'); } }}>Export my data</button></div>{privacyMessage && <p className="settings-privacy-note">{privacyMessage}</p>}</article>
        </div>}

        {activeTab === 'model' && <div className="settings-section"><div className="settings-section-title"><Cpu size={22} /><div><h2>Wallet AI Model</h2><p>Hot-swappable local GGUF model management with validation before activation.</p></div></div><WalletModelSettings /></div>}

        {activeTab === 'typography' && <div className="settings-section"><div className="settings-section-title"><Type size={22}/><div><h2>Fonts & Typography</h2><p>Choose a safe local typeface and readable application scale without changing your WALLET theme.</p></div></div><TypographyManager /></div>}
      {activeTab === 'theme' && <div className="settings-section">
          <div className="settings-section-title"><Palette size={22} /><div><h2>Theme & Interface Customizer</h2><p>Build reusable local presets without exposing credentials, financial state, or CSS source to Wallet AI.</p></div></div>
          <ThemeManager />
        </div>}
      </section>
    </div>
    {pinPresence.present && <div className="settings-modal-layer transient-layer" data-state={pinPresence.phase} role="presentation"><section ref={pinModalRef} className="settings-pin-modal transient-dialog" data-state={pinPresence.phase}><header><div><LockKeyhole size={20} /><span><strong>Change Wallet PIN</strong><small>BACKEND_CONTRACT_PREPARED</small></span></div><button type="button" onClick={closePinModal}>×</button></header><BackendStatePanel status="error" title="Security service not implemented" message="WALLET will never accept or claim to update a PIN locally. The future authenticated security API will own this operation." /><button className="settings-primary" type="button" onClick={closePinModal}>Close</button></section></div>}
  </div>;
}
