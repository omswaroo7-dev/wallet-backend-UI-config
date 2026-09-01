import { useCallback, useEffect, useRef, useState } from 'react';
import { LockKeyhole, ShieldCheck, X } from 'lucide-react';
import { useAnimatedPresence, useTransientDismiss } from '@/hooks/useAutoDismiss.js';

export default function SecureAuthorizationModal({ open, title = 'AUTHORIZE ACTION', recipient, amount, details = [], onCancel, onAuthorize, onAuthorized }) {
  const [secret, setSecret] = useState('');
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const modalRef = useRef(null);
  const inputRef = useRef(null);
  const presence = useAnimatedPresence(open, 220);
  const close = useCallback(() => { setSecret(''); setStatus('idle'); setMessage(''); onCancel?.(); }, [onCancel]);
  useTransientDismiss({ open, onDismiss: close, containerRef: modalRef, closeOnOutside: false, closeOnEscape: status !== 'submitting', closeOnWindowBlur: false });
  useEffect(() => { if (open) window.setTimeout(() => inputRef.current?.focus(), 40); else setSecret(''); }, [open]);
  if (!presence.present) return null;

  const submit = async (event) => {
    event.preventDefault();
    if (!secret) { setMessage('Enter your WALLET PIN to continue.'); return; }
    const ephemeralSecret = secret;
    setSecret('');
    setStatus('submitting'); setMessage('Verifying with WALLET…');
    try {
      const result = await onAuthorize(ephemeralSecret);
      if (result === 'authorization_success') {
        setStatus('success');
        setMessage('Authorization confirmed by WALLET.');
        try {
          const completed = await onAuthorized?.('authorization_success');
          if (completed === false) setMessage('Authorization succeeded. WALLET did not complete the requested action.');
        } catch {
          setMessage('Authorization succeeded. WALLET did not complete the requested action.');
        }
      } else {
        setStatus('failed');
        setMessage('Authorization failed.');
      }
    } catch (error) {
      setStatus('failed'); setMessage(error instanceof Error ? error.message : 'WALLET service unavailable.');
    }
  };

  return <div className="secure-auth-layer transient-layer" data-state={presence.phase} role="presentation">
    <section className="secure-auth-modal transient-dialog" ref={modalRef} data-state={presence.phase} role="dialog" aria-modal="true" aria-labelledby="secure-auth-title">
      <header><span className="secure-auth-icon"><LockKeyhole size={20} /></span><div><small>TRUSTED WALLET VERIFICATION</small><strong id="secure-auth-title">{title}</strong></div><button type="button" onClick={close} aria-label="Cancel authorization" disabled={status === 'submitting'}><X size={18} /></button></header>
      <div className="secure-auth-summary">{recipient && <span><small>Recipient</small><strong>{recipient}</strong></span>}{amount && <span><small>Amount</small><strong>{amount}</strong></span>}{details.map((item) => <span key={item.label}><small>{item.label}</small><strong>{item.value}</strong></span>)}</div>
      <div className="secure-auth-boundary"><ShieldCheck size={17} /><p>Your PIN is sent only to the trusted WALLET verification endpoint. It is not added to Wallet AI messages, analytics, logs, theme storage, or conversation state.</p></div>
      <form onSubmit={submit}><label><span>Enter WALLET PIN</span><input ref={inputRef} type="password" inputMode="numeric" autoComplete="current-password" value={secret} maxLength={128} onChange={(event) => setSecret(event.target.value.replace(/\s/g, ''))} placeholder="••••••" disabled={status === 'submitting' || status === 'success'} /></label>{message && <p className={`secure-auth-message ${status}`}>{message}</p>}<div className="secure-auth-buttons"><button type="button" onClick={close} disabled={status === 'submitting'}>Cancel</button><button type="submit" className="authorize" disabled={!secret || status === 'submitting' || status === 'success'}>{status === 'submitting' ? 'Verifying…' : 'Authorize'}</button></div></form>
    </section>
  </div>;
}
