import { useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useServerStore } from '@/stores/serverStore';

export default function ConnectionErrorScreen() {
  const retry = useServerStore((state) => state.retry);
  const retrying = useServerStore((state) => state.retrying);
  const enterPreview = useServerStore((state) => state.enterPreview);
  const [skipBusy, setSkipBusy] = useState(false);

  const skip = () => {
    if (skipBusy) return;
    setSkipBusy(true);
    try { enterPreview(); }
    finally { setSkipBusy(false); }
  };

  return (
    <main className="connection-error-screen">
      <section className="connection-error-card" aria-labelledby="wallet-connection-title">
        <div className="connection-error-brand"><img src="./assets/wallet-logo.png" alt="WALLET" /></div>
        <div className="connection-error-icon" aria-hidden="true"><WifiOff size={24} /></div>
        <p className="connection-error-eyebrow">Check your internet</p>
        <h1 id="wallet-connection-title">Can&apos;t connect to WALLET servers</h1>
        <p className="connection-error-copy">Check your internet connection and try again. WALLET couldn&apos;t reach its servers. Your local data hasn&apos;t been changed.</p>
        <button className="connection-reload-button" type="button" onClick={() => void retry()} disabled={retrying} aria-label={retrying ? 'Checking WALLET server connection' : 'Reload WALLET connection'}>
          <RefreshCw size={17} className={retrying ? 'spin' : ''} />
          {retrying ? 'Checking connection…' : 'Reload'}
        </button>
        {import.meta.env.DEV && <button className="connection-skip-button" type="button" onClick={skip} disabled={skipBusy || retrying}>Skip</button>}
        <small className="connection-error-note">We&apos;ll reconnect when WALLET servers are available.</small>
      </section>
    </main>
  );
}
