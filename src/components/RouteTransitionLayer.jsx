import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Activity, Bot, BrainCircuit, Goal, Home, ListTree, Send, Settings, ShieldCheck, WalletCards } from 'lucide-react';

const ROUTES = [
  { match: (path) => path === '/dashboard' || path === '/', label: 'Home', detail: 'Financial command center', icon: Home, code: '01' },
  { match: (path) => path.startsWith('/activity'), label: 'Activity', detail: 'Ledger and smart receipts', icon: Activity, code: '02' },
  { match: (path) => path.startsWith('/transfer'), label: 'Send & Request', detail: 'Transparent payment flow', icon: Send, code: '03' },
  { match: (path) => path.startsWith('/savings'), label: 'Goal Vaults', detail: 'Server-authoritative savings targets', icon: Goal, code: '04' },
  { match: (path) => path.startsWith('/wallet-ai'), label: 'Wallet AI', detail: 'Natural-language Guardian access', icon: Bot, code: '05' },
  { match: (path) => path.startsWith('/guardian/money-map'), label: 'Money Map', detail: 'Category and merchant drill-down', icon: ListTree, code: '06' },
  { match: (path) => path.startsWith('/guardian'), label: 'Guardian', detail: 'Local merchant intelligence', icon: BrainCircuit, code: '06' },
  { match: (path) => path.startsWith('/wallet/controls'), label: 'Control Center', detail: 'Subscriptions, reviews and disputes', icon: ShieldCheck, code: '07' },
  { match: (path) => path.startsWith('/wallet'), label: 'Wallet', detail: 'Assets and payment methods', icon: WalletCards, code: '07' },
  { match: (path) => path.startsWith('/settings'), label: 'Settings', detail: 'Account and interface controls', icon: Settings, code: '08' },
];
const resolveRoute = (pathname) => ROUTES.find((route) => route.match(pathname)) || ROUTES[0];

const RouteTransitionLayer = memo(function RouteTransitionLayer() {
  const location = useLocation(); const firstRender = useRef(true); const [active, setActive] = useState(false); const [route, setRoute] = useState(() => resolveRoute(location.pathname)); const resolved = useMemo(() => resolveRoute(location.pathname), [location.pathname]);
  useEffect(() => { setRoute(resolved); if (firstRender.current) { firstRender.current = false; return undefined; } setActive(true); const timer = window.setTimeout(() => setActive(false), 420); return () => window.clearTimeout(timer); }, [location.key, resolved]);
  const Icon = route.icon;
  return <div className={`route-transition-layer ${active ? 'active' : ''}`} aria-hidden="true"><div className="route-transition-scan" /><div className="route-transition-trace route-transition-trace-a" /><div className="route-transition-trace route-transition-trace-b" /><div className="route-transition-card"><div className="route-transition-icon"><Icon size={18} strokeWidth={1.9} /></div><div className="route-transition-copy"><small>NAV / {route.code}</small><strong>{route.label}</strong><span>{route.detail}</span></div><div className="route-transition-ring"><i /><b /></div></div></div>;
});
export default RouteTransitionLayer;
