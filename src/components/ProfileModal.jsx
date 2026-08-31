import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Bell, Building2, Camera, ChevronLeft, CreditCard, Download, ImagePlus, LogOut, Repeat2, Settings, ShieldCheck, Trash2, UserRound, X } from 'lucide-react';
import { useServerStore } from '@/stores/serverStore';
import BackendStatePanel from '@/components/states/BackendStatePanel';
import DemoBadge from '@/components/states/DemoBadge';
import { useAnimatedPresence, useTransientDismiss } from '@/hooks/useAutoDismiss.js';
import CameraCaptureModal from '@/components/CameraCaptureModal.jsx';
import { loadLocalProfilePhoto, processProfilePhotoFile, saveLocalProfilePhoto } from '@/profile/localProfilePhoto';
import { deriveAttentionItems } from '@/recovery/recoveryEngine';
import { loadRecoveryNotificationPreferences, saveRecoveryNotificationPreferences } from '@/recovery/notificationPrefs';
import { desktopBridge } from '@/platform/desktopBridge';

function ShelfButton({ icon: Icon, title, subtitle, onClick }) {
  return <button type="button" className="profile-shelf-item" onClick={onClick}><span className="profile-shelf-icon"><Icon size={18} /></span><span><strong>{title}</strong><small>{subtitle}</small></span><span>›</span></button>;
}

export default function ProfileModal({ open, onClose, initialSection = 'menu' }) {
  const navigate = useNavigate();
  const userResource = useServerStore((state) => state.user);
  const cardsResource = useServerStore((state) => state.cards);
  const banksResource = useServerStore((state) => state.banks);
  const logout = useServerStore((state) => state.logout);
  const demoMode = useServerStore((state) => state.demoMode); const transactions = useServerStore((state) => state.transactions.data || []); const walletId = useServerStore((state) => state.session?.walletId || state.wallet.data?.walletId || '');
  const [section, setSection] = useState(initialSection);
  const panelRef = useRef(null);
  const fileInputRef = useRef(null);
  const [localPhoto, setLocalPhoto] = useState(() => loadLocalProfilePhoto());
  const [cameraOpen, setCameraOpen] = useState(false);
  const [photoError, setPhotoError] = useState(''); const [notificationPrefs, setNotificationPrefs] = useState(() => loadRecoveryNotificationPreferences()); const [autopayNotifications, setAutopayNotifications] = useState([]);
  const presence = useAnimatedPresence(open, 300);
  useTransientDismiss({ open, onDismiss: onClose, containerRef: panelRef, closeOnOutside: true, closeOnEscape: true, closeOnWindowBlur: true });

  useEffect(() => { if (open) setSection(initialSection || 'menu'); }, [open, initialSection]);
  useEffect(() => { if (!open || section !== 'notifications' || !walletId) return; const bridge = desktopBridge(); if (!bridge?.autopay) return; void bridge.autopay.notifications(walletId).then((items) => setAutopayNotifications(items.slice(-20).reverse())).catch(() => setAutopayNotifications([])); }, [open, section, walletId]);
  const user = userResource.data;
  const cards = cardsResource.data || [];
  const banks = banksResource.data || [];
  const localNotifications = useMemo(() => deriveAttentionItems(transactions).slice(0,20), [transactions]);
  const updateNotificationPrefs = (patch) => { const next = saveRecoveryNotificationPreferences({ ...notificationPrefs, ...patch }); setNotificationPrefs(next); };
  const title = useMemo(() => ({ menu: 'Profile & Account', account: 'Account Info', payments: 'Cards & Bank Accounts', privacy: 'Data & Privacy', notifications: 'Notifications' }[section] || 'Profile & Account'), [section]);
  const effectiveAvatar = localPhoto?.kind === 'custom' ? localPhoto.dataUrl : localPhoto?.kind === 'removed' ? '' : (user?.avatarUrl || '');
  const initials = (user?.name || 'WALLET Account').split(/\s+/).filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'W';
  if (!presence.present) return null;

  const choosePhoto = async (event) => {
    const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
    try { const dataUrl = await processProfilePhotoFile(file); const next = { kind: 'custom', dataUrl }; saveLocalProfilePhoto(next); setLocalPhoto(next); setPhotoError(''); }
    catch (error) { setPhotoError(error instanceof Error ? error.message : 'Photo could not be processed.'); }
  };
  const useCapturedPhoto = (dataUrl) => { const next = { kind: 'custom', dataUrl }; saveLocalProfilePhoto(next); setLocalPhoto(next); setPhotoError(''); setCameraOpen(false); };
  const removePhoto = () => { const next = { kind: 'removed' }; saveLocalProfilePhoto(next); setLocalPhoto(next); setPhotoError(''); };

  const body = <><div className="profile-layer transient-layer" data-state={presence.phase} role="presentation">
    <aside ref={panelRef} className="profile-drawer transient-drawer" data-state={presence.phase} role="dialog" aria-modal="true" aria-label={title}>
      <header className="profile-drawer-head">{section !== 'menu' ? <button type="button" onClick={() => setSection('menu')} aria-label="Back"><ChevronLeft size={20} /></button> : <span className="profile-drawer-brand"><img src="./assets/wallet-icon.png" alt="" /><strong>WALLET</strong></span>}<div><strong>{title}</strong><small>{demoMode ? 'DEMO / PREVIEW data' : 'Backend-authoritative account'}</small></div><button type="button" onClick={onClose} aria-label="Close"><X size={19} /></button></header>
      <div className="profile-drawer-body" tabIndex={0} aria-label="Profile content"><DemoBadge />
        {section === 'menu' && <>
          <section className="profile-summary">{effectiveAvatar ? <img src={effectiveAvatar} alt={`${user?.name || 'WALLET'} profile`} /> : <span className="profile-summary-avatar-fallback" aria-label="Profile avatar unavailable">{initials}</span>}<div><strong>{user?.name || 'WALLET Account'}</strong><small>{user?.email || 'Account data unavailable'}</small><span>{user?.plan || 'Server account'}</span></div></section>
          <section className="profile-photo-control"><input ref={fileInputRef} type="file" accept="image/*" hidden onChange={(event) => void choosePhoto(event)} /><div><strong>Profile photo</strong><small>Stored locally on this device unless a future authenticated profile service explicitly synchronizes it.</small></div><div className="profile-photo-actions"><button type="button" onClick={() => fileInputRef.current?.click()}><ImagePlus size={16} />Choose from files</button><button type="button" onClick={() => setCameraOpen(true)}><Camera size={16} />Take photo</button><button type="button" onClick={removePhoto}><Trash2 size={16} />Remove photo</button></div>{photoError && <p className="profile-photo-error">{photoError}</p>}</section>
          <nav className="profile-shelf" aria-label="Profile controls"><span className="profile-shelf-group-label">ACCOUNT</span><ShelfButton icon={UserRound} title="Account Info" subtitle="Identity and contact details" onClick={() => setSection('account')} /><ShelfButton icon={CreditCard} title="Cards & Bank Accounts" subtitle="Server-linked payment methods" onClick={() => setSection('payments')} /><span className="profile-shelf-group-label">AUTOMATION</span><ShelfButton icon={Repeat2} title="AutoPay" subtitle="Schedules and recurring payment controls" onClick={() => { onClose(); navigate('/settings?tab=autopay'); }} /><span className="profile-shelf-group-label">CONTROL</span><ShelfButton icon={Bell} title="Notifications" subtitle="Account alert preferences" onClick={() => setSection('notifications')} /><ShelfButton icon={ShieldCheck} title="Data & Privacy" subtitle="Backend-managed account controls" onClick={() => setSection('privacy')} /><ShelfButton icon={Settings} title="Settings" subtitle="Interface and backend-ready controls" onClick={() => { onClose(); navigate('/settings'); }} /></nav>
          <button className="profile-logout" type="button" onClick={() => void logout()}><LogOut size={17} />Log Out</button>
          <p className="profile-trust-note">Logout clears only local authorization. It never deletes a wallet, ledger, starter credit, or account on the backend.</p>
        </>}

        {section === 'account' && <section className="profile-subview"><div className="profile-subview-intro"><UserRound size={22} /><div><h3>Account information</h3><p>Rendered only from authoritative backend data.</p></div></div>{user ? <div className="profile-info-list">{[['Legal name', user.legalName || user.name], ['Email', user.email || 'Not supplied'], ['Mobile', user.mobile || 'Not supplied'], ['Address', user.address || 'Not supplied'], ['Account ID', user.accountId], ['Wallet ID', user.walletId]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div> : <BackendStatePanel status={userResource.status} message={userResource.error || undefined} compact />}</section>}

        {section === 'payments' && <section className="profile-subview"><div className="profile-subview-intro"><CreditCard size={22} /><div><h3>Cards & bank accounts</h3><p>No local payment method is invented when backend data is absent.</p></div></div>{cardsResource.status === 'success' || cardsResource.status === 'empty' ? <div className="profile-payment-list">{cards.map((card) => <article key={card.id}><span><CreditCard size={18} /></span><div><strong>{card.label}</strong><small>•••• {card.last4} · {card.status || 'status not supplied'}</small></div></article>)}{banks.map((bank) => <article key={bank.id}><span><Building2 size={18} /></span><div><strong>{bank.name}</strong><small>{bank.type} · •••• {bank.last4} · {bank.status}</small></div></article>)}{!cards.length && !banks.length && <BackendStatePanel status="empty" compact />}</div> : <BackendStatePanel status={cardsResource.status} message={cardsResource.error || undefined} compact />}</section>}

        {section === 'privacy' && <section className="profile-subview"><div className="profile-subview-intro"><ShieldCheck size={22} /><div><h3>Data & Privacy</h3><p>Privacy preferences will be loaded and saved by the WALLET backend.</p></div></div><BackendStatePanel status={demoMode ? 'error' : 'idle'} title={demoMode ? 'DEMO only' : 'Awaiting backend integration'} message={demoMode ? 'Demo mode does not simulate production privacy settings.' : 'No local toggle is presented as an authoritative account setting.'} compact /><button className="profile-data-download" type="button" disabled><Download size={17} />Account data download requires backend</button></section>}

        {section === 'notifications' && <section className="profile-subview recovery-notifications"><div className="profile-subview-intro"><Bell size={22} /><div><h3>Notification Center</h3><p>Local reminders are derived from loaded WALLET state. Email/SMS/push delivery still requires the backend.</p></div></div><div className="quiet-hours-card"><label><span><strong>Financial quiet hours</strong><small>Suppress non-critical local notification surfacing only. Financial processing is never paused.</small></span><input type="checkbox" checked={notificationPrefs.quietHoursEnabled} onChange={(event) => updateNotificationPrefs({ quietHoursEnabled: event.target.checked })}/></label><div><label>From<input type="time" value={notificationPrefs.quietStart} onChange={(event) => updateNotificationPrefs({ quietStart: event.target.value })}/></label><label>To<input type="time" value={notificationPrefs.quietEnd} onChange={(event) => updateNotificationPrefs({ quietEnd: event.target.value })}/></label></div><small>Critical security notifications may bypass quiet hours according to future authoritative product policy.</small></div><div className="local-notification-list">{autopayNotifications.map((item) => <button key={item.id} type="button" onClick={() => { onClose(); navigate('/settings?tab=autopay'); }}><i className={item.type.includes('failed') || item.type.includes('missed') ? 'danger' : item.type.includes('completed') ? 'success' : 'warning'}/><span><strong>{item.title}</strong><small>{item.body}</small></span></button>)}{localNotifications.map((item) => <button key={item.id} type="button" onClick={() => { onClose(); navigate(`/activity/${item.transactionId}`); }}><i className={item.severity}/><span><strong>{item.title}</strong><small>{item.detail}</small></span></button>)}{!localNotifications.length && !autopayNotifications.length && <p>No payments or AutoPay rules need your attention.</p>}</div><BackendStatePanel status="idle" title="Remote notification delivery not connected" message="WALLET will not claim email, SMS, or push settings were saved without the authoritative service." compact /></section>}
      </div>
    </aside>
  </div><CameraCaptureModal open={cameraOpen} onCancel={() => setCameraOpen(false)} onUsePhoto={useCapturedPhoto} /></>;
  return createPortal(body, document.body);
}
