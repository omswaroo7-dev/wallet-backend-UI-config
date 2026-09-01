import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Eye, LogOut } from 'lucide-react';
import Sidebar from '@/components/Sidebar.jsx';
import Header from '@/components/Header.jsx';
import GraphicalBackdrop from '@/components/GraphicalBackdrop.jsx';
import RouteTransitionLayer from '@/components/RouteTransitionLayer.jsx';
import { dismissTransientUi } from '@/hooks/useAutoDismiss.js';
import MonthlyArchivePrompt from '@/components/MonthlyArchivePrompt.jsx';
import { useServerStore } from '@/stores/serverStore';

const SPOTLIGHT_SELECTOR = [
  '.glass-surface',
  '.vault-card',
  '.buddy-panel',
  '.buddy-metric',
  '.wallet-ai-chat',
  '.ai-telemetry',
  '.ai-agent-supervisor',
  '.settings-money-card',
  '.settings-custom-theme',
  '.activity-metrics article',
  '.payment-grid article',
  '.quick-settings',
  '.security-center',
].join(',');

export default function AppShell({ children }) {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const runtimeMode = useServerStore((state) => state.runtimeMode);
  const previewMode = runtimeMode === 'ui_preview';
  const exitPreview = useServerStore((state) => state.exitPreview);

  useEffect(() => {
    setMobileOpen(false);
    dismissTransientUi('navigation');
  }, [location.pathname]);

  const handlePointerMove = useCallback((event) => {
    if (event.pointerType === 'touch') return;
    const target = event.target instanceof Element ? event.target.closest(SPOTLIGHT_SELECTOR) : null;
    if (!(target instanceof HTMLElement)) return;
    const rect = target.getBoundingClientRect();
    target.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
    target.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
  }, []);

  return (
    <div
      className={`unified-shell ${mobileOpen ? 'mobile-open' : ''}`}
      onPointerMove={handlePointerMove}
    >
      <GraphicalBackdrop />
      <Sidebar onNavigate={() => setMobileOpen(false)} />
      <section className={`unified-workspace ${previewMode ? 'preview-active' : ''}`}>
        <Header onMenuToggle={() => setMobileOpen((value) => !value)} />
        {previewMode && <div className="ui-preview-banner" role="status"><span><Eye size={15}/><strong>UI PREVIEW</strong><small>Server not connected · financial actions unavailable</small></span><button type="button" onClick={() => void exitPreview()}><LogOut size={14}/>Exit Preview</button></div>}
        <main className="unified-content">
          <div className="route-page-stage">{children}</div>
        </main>
        <RouteTransitionLayer />
      </section>
      <MonthlyArchivePrompt />
      <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />
    </div>
  );
}
