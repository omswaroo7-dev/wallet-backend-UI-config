import { useCallback, useEffect, useState } from 'react';
import { Archive, Clock3, FileLock2, X } from 'lucide-react';
import { useServerStore } from '@/stores/serverStore';
import { useGuardianStore } from '@/stores/guardianStore';
import { detectArchivePrompt, dismissArchive, markPeriodObserved, periodLabel, saveMonthlyArchive, snoozeArchive } from '@/archive/monthlyArchive';

export default function MonthlyArchivePrompt() {
  const transactions = useServerStore((state) => state.transactions.data || []);
  const intelligence = useGuardianStore((state) => state.intelligence);
  const [prompt, setPrompt] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const evaluate = useCallback(() => { const next = detectArchivePrompt(); markPeriodObserved(); setPrompt(next); }, []);
  useEffect(() => { evaluate(); const onFocus = () => evaluate(); const onVisibility = () => { if (document.visibilityState === 'visible') evaluate(); }; window.addEventListener('focus', onFocus); document.addEventListener('visibilitychange', onVisibility); return () => { window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onVisibility); }; }, [evaluate]);
  if (!prompt) return null;
  const closeNotNow = () => { dismissArchive(prompt.period); setPrompt(null); };
  const remindLater = () => { snoozeArchive(prompt.period); setPrompt(null); };
  const create = async () => {
    setSaving(true); setError('');
    try { const result = await saveMonthlyArchive(transactions, intelligence, prompt.period); if (result.saved) setPrompt(null); }
    catch (archiveError) { setError(archiveError instanceof Error ? archiveError.message : 'Archive could not be created.'); }
    finally { setSaving(false); }
  };
  return <div className="monthly-archive-layer" role="presentation"><section className="monthly-archive-modal" role="dialog" aria-modal="true" aria-label="Monthly archive"><header><span><Archive size={21} /></span><div><small>MONTHLY ARCHIVE</small><h2>{prompt.missedTransition ? `${periodLabel(prompt.period)} ended while WALLET was closed.` : `${periodLabel(prompt.period)} is almost over.`}</h2></div><button onClick={closeNotNow} aria-label="Close"><X size={18} /></button></header><p>Would you like to create a self-contained receipt archive for this month?</p><div className="archive-privacy-note"><FileLock2 size={18} /><span><strong>Financial information will be written to the HTML file.</strong><small>WALLET never exports PINs, passwords, OTPs, authorization tokens, API keys, or Guardian local-service secrets.</small></span></div>{error && <p className="archive-error">{error}</p>}<footer><button onClick={remindLater} disabled={saving}><Clock3 size={16} />Remind me later</button><button onClick={closeNotNow} disabled={saving}>Not now</button><button className="archive-primary" onClick={() => void create()} disabled={saving}>{saving ? 'Choose destination…' : 'Create archive'}</button></footer></section></div>;
}
