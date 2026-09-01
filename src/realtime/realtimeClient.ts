import { runtimeConfig } from '@/config/runtime';

export const WALLET_REALTIME_EVENTS = [
  'wallet.balance.updated',
  'transaction.created',
  'transaction.pending',
  'transaction.completed',
  'transaction.failed',
  'payment.received',
  'payment.sent',
  'goal.updated',
  'session.revoked',
  'account.security.changed',
] as const;

export type WalletRealtimeEventName = typeof WALLET_REALTIME_EVENTS[number];
export type RealtimeStatus = 'not_configured' | 'connecting' | 'connected' | 'offline' | 'closed';

export interface WalletRealtimeEvent {
  event: WalletRealtimeEventName;
  occurredAt: string;
  resourceId?: string;
}

export interface RealtimeClient {
  status: RealtimeStatus;
  connect(accessToken?: string): void;
  disconnect(): void;
  subscribe(listener: (event: WalletRealtimeEvent) => void): () => void;
}

const eventNames = new Set<string>(WALLET_REALTIME_EVENTS);

function isWalletRealtimeEvent(value: unknown): value is WalletRealtimeEvent {
  if (!value || typeof value !== 'object') return false;
  const input = value as Record<string, unknown>;
  return typeof input.event === 'string' && eventNames.has(input.event)
    && typeof input.occurredAt === 'string' && !Number.isNaN(Date.parse(input.occurredAt))
    && (input.resourceId === undefined || typeof input.resourceId === 'string');
}

export class BrowserRealtimeClient implements RealtimeClient {
  status: RealtimeStatus = runtimeConfig.realtimeConfigured ? 'closed' : 'not_configured';
  private socket: WebSocket | null = null;
  private listeners = new Set<(event: WalletRealtimeEvent) => void>();

  connect(_accessToken?: string): void {
    if (!runtimeConfig.realtimeConfigured || !runtimeConfig.realtimeUrl) {
      this.status = 'not_configured';
      return;
    }
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) return;

    this.status = 'connecting';
    // Browser WebSocket does not permit setting an Authorization header. WALLET therefore
    // never places credentials in the URL. The future backend must authenticate realtime
    // using a secure same-site session or a short-lived one-time realtime ticket negotiated
    // over authenticated HTTPS. That negotiation is intentionally not faked here.
    const socket = new WebSocket(runtimeConfig.realtimeUrl);
    this.socket = socket;
    socket.addEventListener('open', () => { this.status = 'connected'; });
    socket.addEventListener('close', () => {
      if (this.socket === socket) this.socket = null;
      this.status = 'closed';
    });
    socket.addEventListener('error', () => { this.status = 'offline'; });
    socket.addEventListener('message', (message) => {
      try {
        const parsed: unknown = JSON.parse(String(message.data));
        if (!isWalletRealtimeEvent(parsed)) return;
        this.listeners.forEach((listener) => listener(parsed));
      } catch {
        // Invalid/untrusted realtime payloads are ignored; a refresh is never synthesized.
      }
    });
  }

  disconnect(): void {
    this.socket?.close(1000, 'client_disconnect');
    this.socket = null;
    this.status = runtimeConfig.realtimeConfigured ? 'closed' : 'not_configured';
  }

  subscribe(listener: (event: WalletRealtimeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const realtimeClient = new BrowserRealtimeClient();
