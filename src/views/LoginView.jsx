import { RefreshCw, ShieldCheck } from 'lucide-react';
import { useServerStore } from '@/stores/serverStore';

export default function LoginView() {
  const retry = useServerStore((state) => state.retry);
  const retrying = useServerStore((state) => state.retrying);

  return (
    <main className="login-screen truthful-auth-screen">
      <section className="login-card truthful-auth-card">
        <div className="login-brand"><img src="./assets/wallet-logo.png" alt="WALLET logo" /><div><strong>WALLET</strong><small>SECURE FINANCIAL DESKTOP</small></div></div>
        <div className="login-shield"><ShieldCheck size={30} /></div>
        <h1>Sign in required</h1>
        <p>WALLET reached its servers, but this installation does not currently have an active signed-in session.</p>
        <div className="login-account-hint" role="status"><span>WALLET account</span><strong>Secure session required</strong><small>WALLET does not depend on an external email provider. Account access is provided only by the configured WALLET service; no email password is stored in this app.</small></div>
        <button type="button" onClick={() => void retry()} disabled={retrying}><RefreshCw size={17} className={retrying ? 'spin' : ''} />{retrying ? 'Checking session…' : 'Check session again'}</button>
        <small className="login-footnote">WALLET never creates a fake session or local account to bypass authentication.</small>
      </section>
    </main>
  );
}
