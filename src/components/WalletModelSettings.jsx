import { useEffect, useState } from 'react';
import { Cpu, RefreshCw, Replace, ShieldCheck } from 'lucide-react';
import { desktopBridge } from '@/platform/desktopBridge';

const toneFor = (status) => status === 'ready' ? 'ready' : status === 'loading' ? 'loading' : status === 'not_installed' ? 'muted' : 'warning';

export function WalletModelStatus({ compact = false }) {
  const [model, setModel] = useState({ status: 'loading', message: 'Wallet AI Model loading' });
  useEffect(() => {
    let active = true; const desktop = desktopBridge();
    if (!desktop) { setModel({ status: 'not_installed', message: 'Wallet AI Model not installed', detail: 'Local GGUF loading is available in WALLET desktop.' }); return undefined; }
    void desktop.gguf.status().then((result) => active && setModel(result)).catch(() => active && setModel({ status: 'corrupt', message: 'Wallet AI Model could not be loaded' }));
    return () => { active = false; };
  }, []);
  return <span className={`wallet-model-status model-${toneFor(model.status)} ${compact ? 'compact' : ''}`}><i /><span><strong>{model.message}</strong>{!compact && model.detail && <small>{model.detail.replaceAll('_', ' ')}</small>}</span></span>;
}

export default function WalletModelSettings() {
  const [model, setModel] = useState({ status: 'loading', message: 'Wallet AI Model loading' });
  const [busy, setBusy] = useState(false);
  const desktop = desktopBridge();
  const refresh = async () => {
    if (!desktop) { setModel({ status: 'not_installed', message: 'Wallet AI Model not installed', detail: 'Open the Electron desktop build to manage the local GGUF model.' }); return; }
    setBusy(true); setModel((current) => ({ ...current, status: 'loading', message: 'Wallet AI Model loading' }));
    try { setModel(await desktop.gguf.verify()); } catch { setModel({ status: 'corrupt', message: 'Wallet AI Model could not be loaded' }); } finally { setBusy(false); }
  };
  const replace = async () => {
    if (!desktop) return refresh();
    setBusy(true);
    try { const result = await desktop.gguf.replace(); if (result.status !== 'cancelled') setModel(result); }
    catch { setModel({ status: 'corrupt', message: 'Wallet AI Model could not be loaded', detail: 'replacement_failed' }); }
    finally { setBusy(false); }
  };
  useEffect(() => { void refresh(); }, []);
  return <article className="wallet-model-card settings-money-card"><div className="settings-card-heading"><strong>Wallet AI Model</strong><Cpu size={20} /></div><div className={`wallet-model-panel model-${toneFor(model.status)}`}><span className="wallet-model-orb"><Cpu size={22} /></span><div><small>STATUS</small><strong>{model.message}</strong><p>{model.status === 'ready' ? `GGUF verified · context ${model.manifest?.contextLength || 'configured'} tokens` : model.detail ? model.detail.replaceAll('_', ' ') : 'The rest of WALLET remains available without a model.'}</p></div></div><div className="wallet-model-actions"><button type="button" onClick={() => void replace()} disabled={busy}><Replace size={16} />Replace model…</button><button type="button" onClick={() => void refresh()} disabled={busy}><RefreshCw size={16} />Verify model</button></div><div className="wallet-model-security"><ShieldCheck size={17} /><p>The model is replaceable and has no direct authority over balances, ledger mutation, PIN/password values, Guardian security, or server-side payment execution.</p></div></article>;
}
