import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, Menu, RefreshCw, Search } from 'lucide-react';
import { useUiStore } from '@/stores/uiStore';
import { useServerStore } from '@/stores/serverStore';
import { primaryNavigation } from '@/components/Sidebar.jsx';
import ProfileModal from '@/components/ProfileModal.jsx';
import { CURRENCY_META, SUPPORTED_CURRENCIES } from '@/lib/currencyEngine.js';
import { dismissTransientUi, useAnimatedPresence, useTransientDismiss } from '@/hooks/useAutoDismiss.js';
import ConnectionStatus from '@/components/states/ConnectionStatus';
import DemoBadge from '@/components/states/DemoBadge';
import { loadLocalProfilePhoto, PROFILE_PHOTO_EVENT } from '@/profile/localProfilePhoto';

const CurrencyShelf = memo(function CurrencyShelf() {
  const currency = useUiStore((state) => state.displayCurrency);
  const setCurrency = useUiStore((state) => state.setCurrency);
  const refreshFx = useUiStore((state) => state.refreshFx);
  const fxStatus = useUiStore((state) => state.fx.status);
  const fxCached = useUiStore((state) => state.fx.cached);
  const fxRateDate = useUiStore((state) => state.fx.rateDate);
  const fxRates = useUiStore((state) => state.fx.rates);
  const fxCoverageCount = useUiStore((state) => state.fx.coverageCount);
  const fxAttribution = useUiStore((state) => state.fx.attribution);
  const [open, setOpen] = useState(false);
  const [currencySearch, setCurrencySearch] = useState('');
  const shelfRef = useRef(null);
  const closeCurrency = useCallback(() => { setOpen(false); setCurrencySearch(''); }, []);
  const currencyPresence = useAnimatedPresence(open, 240);
  useTransientDismiss({ open, onDismiss: closeCurrency, containerRef: shelfRef, closeOnOutside: true, closeOnEscape: true, closeOnWindowBlur: true });

  const visibleCurrencies = useMemo(() => {
    const needle = currencySearch.trim().toLowerCase();
    if (!needle) return SUPPORTED_CURRENCIES;
    return SUPPORTED_CURRENCIES.filter((item) => item.code.toLowerCase().includes(needle) || item.name.toLowerCase().includes(needle) || item.symbol.toLowerCase().includes(needle));
  }, [currencySearch]);

  const rateAvailable = (code) => code === 'USD' || (Number.isFinite(Number(fxRates?.[code])) && Number(fxRates[code]) > 0);
  const selectCurrency = (code) => {
    if (!rateAvailable(code)) return;
    setCurrency(code);
    closeCurrency();
  };

  return (
    <div ref={shelfRef} className={`header-currency top-shelf-control ${open ? 'open' : ''}`}>
      <button type="button" className="header-currency-trigger" onClick={() => { if (!open) dismissTransientUi('open-currency'); setOpen((value) => !value); }} aria-expanded={open} aria-haspopup="listbox" aria-label={`Display currency ${currency}`}>
        <span className="header-currency-symbol">{CURRENCY_META[currency]?.symbol}</span><strong>{currency}</strong><ChevronDown size={14} />
      </button>
      {currencyPresence.present && <div className="header-currency-menu transient-popover" data-state={currencyPresence.phase} role="listbox" aria-label="Display currency">
        <header><span><strong>Display currency</strong><small>Reference conversion only · never changes ledger currency</small></span><button type="button" onClick={() => void refreshFx(true)} disabled={fxStatus === 'loading'} aria-label="Refresh exchange rates"><RefreshCw className={fxStatus === 'loading' ? 'spin' : ''} size={15} /></button></header>
        <label className="header-currency-search"><Search size={14} /><input value={currencySearch} onChange={(event) => setCurrencySearch(event.target.value)} placeholder="Search 153 currencies…" aria-label="Search currencies" /></label>
        <div className="header-currency-options" role="presentation">{visibleCurrencies.map((item) => {
          const available = rateAvailable(item.code);
          return <button type="button" key={item.code} className={`${currency === item.code ? 'active' : ''} ${available ? '' : 'unavailable'}`} onClick={() => selectCurrency(item.code)} role="option" aria-selected={currency === item.code} disabled={!available} title={available ? item.name : `${item.name}: current reference rate unavailable`}><span className="currency-symbol">{item.symbol}</span><span><strong>{item.code}</strong><small>{item.name}{available ? '' : ' · rate unavailable'}</small></span>{currency === item.code && <i aria-hidden="true" />}</button>;
        })}{!visibleCurrencies.length && <p className="header-currency-empty">No currency matches that search.</p>}</div>
        <footer><span>{fxCached ? 'Cached reference rates' : `Reference rates · ${fxRateDate || 'latest'}`}</span><span>{fxCoverageCount || 0}/{SUPPORTED_CURRENCIES.length} coverage{fxAttribution ? ` · ${fxAttribution}` : ''}</span></footer>
      </div>}
    </div>
  );
});

const ProfileShelf = memo(function ProfileShelf() {
  const userResource = useServerStore((state) => state.user);
  const [drawer, setDrawer] = useState({ open: false, section: 'menu' });
  const [localPhoto, setLocalPhoto] = useState(() => loadLocalProfilePhoto());
  useEffect(() => { const sync = () => setLocalPhoto(loadLocalProfilePhoto()); window.addEventListener(PROFILE_PHOTO_EVENT, sync); return () => window.removeEventListener(PROFILE_PHOTO_EVENT, sync); }, []);
  const closeDrawer = useCallback(() => setDrawer({ open: false, section: 'menu' }), []);
  useTransientDismiss({ open: drawer.open, onDismiss: closeDrawer, closeOnOutside: false, closeOnEscape: false, closeOnWindowBlur: true });
  const user = userResource.data;
  const displayName = user?.name || 'WALLET Account';
  const plan = user?.plan || (userResource.status === 'loading' ? 'Loading account…' : 'Backend account');
  const effectiveAvatar = localPhoto?.kind === 'custom' ? localPhoto.dataUrl : localPhoto?.kind === 'removed' ? '' : (user?.avatarUrl || '');
  const initials = displayName.split(/\s+/).filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'W';

  const requestProfile = (section) => {
    if (!drawer.open) dismissTransientUi('open-profile');
    setDrawer((current) => current.open && current.section === section ? { open: false, section: 'menu' } : { open: true, section });
  };

  return <>
    <button type="button" className="unified-icon-button notification top-shelf-control" onClick={() => requestProfile('notifications')} aria-label="Notifications" aria-haspopup="dialog" aria-expanded={drawer.open && drawer.section === 'notifications'}><Bell size={19} /></button>
    <button type="button" className={`unified-profile top-shelf-profile ${drawer.open ? 'active' : ''}`} onClick={() => requestProfile('menu')} aria-haspopup="dialog" aria-expanded={drawer.open}><span><strong>{displayName}</strong><small>{plan}</small></span>{effectiveAvatar ? <img src={effectiveAvatar} alt={`${displayName} profile`} /> : <span className="profile-avatar-fallback" aria-label={`${displayName} profile`}>{initials}</span>}<ChevronDown size={14} aria-hidden="true" /></button>
    <ProfileModal open={drawer.open} onClose={closeDrawer} initialSection={drawer.section} />
  </>;
});

export default function Header({ onMenuToggle }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState('');
  const pageTitle = useMemo(() => {
    if (location.pathname.startsWith('/settings')) return 'Settings';
    if (location.pathname.startsWith('/transfer/send')) return 'Send & Request';
    const match = primaryNavigation.find((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`));
    return match?.label || 'WALLET';
  }, [location.pathname]);
  const submitSearch = (event) => { event.preventDefault(); const value = query.trim(); if (value) navigate(`/activity?search=${encodeURIComponent(value)}`); };

  return <header className="unified-topbar web-prototype-topbar">
    <button type="button" className="mobile-menu-button" onClick={onMenuToggle} aria-label="Toggle navigation"><Menu size={21} /></button>
    <div className="unified-page-context"><span className="page-signal" aria-hidden="true"><i /><i /><i /></span><span className="page-context-copy"><small>WALLET</small><strong>{pageTitle}</strong></span></div>
    <form className="unified-search" onSubmit={submitSearch} role="search"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search server-loaded transactions…" aria-label="Search transactions" /><kbd>↵</kbd></form>
    <div className="unified-top-actions"><DemoBadge /><ConnectionStatus /><CurrencyShelf /><ProfileShelf /></div>
  </header>;
}
