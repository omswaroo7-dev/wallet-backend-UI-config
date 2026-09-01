import { Activity, Bot, BrainCircuit, Goal, Home, WalletCards } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useGuardianStore } from '@/stores/guardianStore';

export const primaryNavigation = [
  { to: '/dashboard', label: 'Home', icon: Home },
  { to: '/activity', label: 'Activity', icon: Activity },
  { to: '/savings', label: 'Goal Vaults', icon: Goal },
  { to: '/wallet-ai', label: 'Wallet AI', icon: Bot },
  { to: '/guardian', label: 'Guardian', icon: BrainCircuit },
  { to: '/wallet', label: 'Wallet', icon: WalletCards },
];

export default function Sidebar({ onNavigate }) {
  const navigate = useNavigate();
  const guardianStatus = useGuardianStore((state) => state.status);
  const guardianMessage = useGuardianStore((state) => state.message);
  const goHome = () => { navigate('/dashboard'); onNavigate?.(); };

  return (
    <aside className="unified-sidebar" aria-label="Primary navigation">
      <button className="unified-brand" onClick={goHome} aria-label="WALLET home">
        <span className="brand-mark premium-brand-mark"><img src="./assets/wallet-icon.png" alt="WALLET logo" /><i className="brand-mark-glow" aria-hidden="true" /></span>
        <span className="brand-copy"><strong>WALLET</strong><small>OBSIDIAN FINANCE</small></span>
      </button>
      <nav className="unified-nav">{primaryNavigation.map(({ to, label, icon: Icon }, index) => <NavLink key={to} to={to} onClick={() => onNavigate?.()} className={({ isActive }) => isActive ? 'active' : ''}><span className="unified-nav-icon"><Icon size={19} /></span><span className="unified-nav-label">{label}</span><span className="unified-nav-index" aria-hidden="true">0{index + 1}</span><i className="unified-nav-trace" aria-hidden="true" /></NavLink>)}</nav>
      <div className="unified-sidebar-footer"><button className={`guardian-chip guardian-${guardianStatus}`} type="button" onClick={() => navigate('/guardian')} title={guardianMessage}><span className="guardian-dot" /><BrainCircuit size={17} aria-hidden="true" /><span><strong>Guardian</strong><small>{guardianStatus.replaceAll('_', ' ')}</small></span></button></div>
    </aside>
  );
}
