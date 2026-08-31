import { CircleAlert, Cloud, CloudOff, LoaderCircle, ShieldAlert } from 'lucide-react';
import { useServerStore } from '@/stores/serverStore';

export default function ConnectionStatus() {
  const connection = useServerStore((state) => state.connection);
  const demoMode = useServerStore((state) => state.demoMode);
  const Icon = demoMode ? CircleAlert
    : connection.status === 'connected' ? Cloud
      : connection.status === 'connecting' ? LoaderCircle
        : connection.status === 'authentication_required' ? ShieldAlert
          : CloudOff;
  return <span className={`central-connection-state connection-${connection.status} ${demoMode ? 'demo' : ''}`} title={connection.message}><Icon size={13} className={connection.status === 'connecting' ? 'spin' : ''} />{demoMode ? 'DEMO' : connection.status.replaceAll('_', ' ')}</span>;
}
