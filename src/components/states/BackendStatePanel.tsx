import { AlertTriangle, CloudOff, DatabaseZap, LoaderCircle, RefreshCw, ShieldAlert } from 'lucide-react';
import type { ResourceStatus } from '@/stores/serverStore';

interface BackendStatePanelProps {
  status: ResourceStatus | 'not_configured' | 'authentication_required';
  title?: string;
  message?: string;
  compact?: boolean;
  onRetry?: () => void;
}

const copy: Record<string, { title: string; message: string }> = {
  idle: { title: 'Waiting for WALLET', message: 'This data will appear when WALLET servers respond.' },
  loading: { title: 'Loading securely', message: 'Waiting for authoritative WALLET data…' },
  empty: { title: 'Nothing here yet', message: 'No records are available for this section.' },
  error: { title: 'Service unavailable', message: 'WALLET could not load this data from its servers.' },
  offline: { title: 'WALLET servers unavailable', message: 'WALLET cannot reach its servers right now.' },
  not_configured: { title: 'WALLET servers unavailable', message: 'This feature needs a WALLET server connection.' },
  authentication_required: { title: 'Sign in required', message: 'Sign in to load your WALLET data.' },
  success: { title: 'Connected', message: 'Authoritative data loaded.' },
};

export default function BackendStatePanel({ status, title, message, compact = false, onRetry }: BackendStatePanelProps) {
  const defaults = copy[status] ?? copy.error;
  const Icon = status === 'loading' ? LoaderCircle : status === 'offline' ? CloudOff : status === 'not_configured' ? DatabaseZap : status === 'authentication_required' ? ShieldAlert : AlertTriangle;
  return (
    <div className={`backend-state-panel ${compact ? 'compact' : ''} state-${status}`} role={status === 'error' || status === 'offline' ? 'alert' : 'status'}>
      <span className="backend-state-icon"><Icon size={compact ? 18 : 24} className={status === 'loading' ? 'spin' : ''} /></span>
      <div><strong>{title || defaults.title}</strong><small>{message || defaults.message}</small></div>
      {onRetry && ['error', 'offline'].includes(status) && <button type="button" onClick={onRetry}><RefreshCw size={15} />Retry</button>}
    </div>
  );
}
