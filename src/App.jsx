import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from '@/components/AppShell.jsx';
import GuardianSync from '@/components/GuardianSync';
import HomeView from '@/views/HomeView.jsx';
import ActivityView, { TransactionDetailsView } from '@/views/ActivityView.jsx';
import SendRequestView from '@/views/SendRequestView.jsx';
import GoalVaultsView from '@/views/GoalVaultsView.jsx';
import WalletAIView from '@/views/WalletAIView.jsx';
import GuardianView from '@/views/GuardianView.jsx';
import MoneyMapView from '@/views/MoneyMapView.jsx';
import ControlCenterView from '@/views/ControlCenterView.jsx';
import ExperienceCenterView from '@/views/ExperienceCenterView.jsx';
import WalletView from '@/views/WalletView.jsx';
import SettingsView from '@/views/SettingsView.jsx';
import AISpendingView from '@/views/AISpendingView.jsx';
import MonthlyArchivesView from '@/views/MonthlyArchivesView.jsx';
import LoginView from '@/views/LoginView.jsx';
import ConnectionErrorScreen from '@/components/ConnectionErrorScreen.jsx';
import WorkspaceHubView from '@/views/WorkspaceHubView.jsx';
import { applyTypographyTokens, TYPOGRAPHY_DEFAULT } from '@/lib/typographyEngine.js';
import { desktopBridge } from '@/platform/desktopBridge';
import { applyThemeTokens } from '@/lib/themeEngine.js';
import { useUiStore } from '@/stores/uiStore';
import { useServerStore } from '@/stores/serverStore';
import { canRenderWalletUi } from '@/runtime/connectionState';

function ThemeSync() {
  const themeState = useUiStore((state) => state.theme);
  useEffect(() => { applyThemeTokens(themeState); }, [themeState]);
  return null;
}


function TypographySync() {
  const typography=useUiStore((state)=>state.typography);
  useEffect(()=>{ let cancelled=false; const apply=async()=>{ if(typography.source==='builtin'){applyTypographyTokens(typography);return;} try{const bridge=desktopBridge(); if(!bridge?.fonts)throw new Error('Desktop font bridge unavailable.'); const local=await bridge.fonts.get(typography.fontId); if(cancelled)return; const face=new FontFace(local.family,`url(${local.dataUrl})`,{weight:String(typography.weight)}); await face.load(); if(cancelled)return; document.fonts.add(face); applyTypographyTokens({...typography,family:`"${local.family}", ${TYPOGRAPHY_DEFAULT.family}`});}catch(error){if(!cancelled){applyTypographyTokens({...TYPOGRAPHY_DEFAULT,scale:typography.scale,weight:typography.weight});console.warn(`[WALLET] Local font could not be loaded. ${error instanceof Error ? error.message : 'Unknown font error.'}`);}}}; void apply(); return()=>{cancelled=true;}; },[typography]); return null;
}

function ReferenceDataSync() {
  const refreshFx = useUiStore((state) => state.refreshFx);
  const hydrated = useUiStore((state) => state.hydrated);
  useEffect(() => {
    if (!hydrated) return undefined;
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') void refreshFx(false); };
    refreshWhenVisible();
    const timer = window.setInterval(refreshWhenVisible, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refreshWhenVisible); };
  }, [hydrated, refreshFx]);
  return null;
}

function AuthenticatedRoutes() {
  return <AppShell><GuardianSync /><Routes>
    <Route path="/" element={<Navigate to="/dashboard" replace />} />
    <Route path="/dashboard" element={<HomeView />} />
    <Route path="/activity" element={<ActivityView />} />
    <Route path="/activity/:id" element={<TransactionDetailsView />} />
    <Route path="/transfer/send" element={<SendRequestView />} />
    <Route path="/savings" element={<GoalVaultsView />} />
    <Route path="/wallet-ai" element={<WalletAIView />} />
    <Route path="/guardian" element={<GuardianView />} />
    <Route path="/guardian/money-map" element={<MoneyMapView />} />
    <Route path="/guardian/ai-spending" element={<AISpendingView />} />
    <Route path="/guardian/archives" element={<MonthlyArchivesView />} />
    <Route path="/wallet" element={<WalletView />} />
    <Route path="/wallet/controls" element={<ControlCenterView />} />
    <Route path="/wallet/experience" element={<ExperienceCenterView />} />
    <Route path="/settings" element={<SettingsView />} />
    <Route path="/workspace" element={<WorkspaceHubView />} />
    <Route path="/settings/themes" element={<Navigate to="/settings?tab=theme" replace />} />
    <Route path="/security" element={<Navigate to="/settings?tab=security" replace />} />
    <Route path="/budget-buddy" element={<Navigate to="/wallet-ai" replace />} />
    <Route path="/budget/allocation" element={<Navigate to="/wallet-ai" replace />} />
    <Route path="/forex" element={<Navigate to="/wallet-ai" replace />} />
    <Route path="/support/ai" element={<Navigate to="/guardian" replace />} />
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes></AppShell>;
}

export default function App() {
  const hydrateUi = useUiStore((state) => state.hydrate);
  const uiHydrated = useUiStore((state) => state.hydrated);
  const bootstrapServer = useServerStore((state) => state.bootstrap);
  const initialized = useServerStore((state) => state.initialized);
  const runtimeMode = useServerStore((state) => state.runtimeMode);
  const startupState = useServerStore((state) => state.startupState);
  useEffect(() => { void hydrateUi(); void bootstrapServer(); }, [hydrateUi, bootstrapServer]);
  if (!uiHydrated || (!initialized && startupState === 'booting')) return <div className="boot-screen"><div className="boot-logo"><img src="./assets/wallet-logo.png" alt="" /></div><span>Preparing WALLET…</span></div>;
  const gate = { runtimeMode, startupState };
  const walletUi = canRenderWalletUi(gate);
  return <><ThemeSync /><TypographySync /><ReferenceDataSync />{walletUi ? <AuthenticatedRoutes /> : startupState === 'connection_error' ? <ConnectionErrorScreen /> : <LoginView />}</>;
}
