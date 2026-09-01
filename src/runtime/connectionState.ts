export type WalletRuntimeMode = 'online' | 'ui_preview' | 'demo';
export type WalletStartupState = 'booting' | 'connected_unauthenticated' | 'authenticated' | 'connection_error' | 'ui_preview' | 'demo';
export type WalletAuthState = 'checking' | 'authentication_required' | 'authenticated';

export interface ConnectionGateState {
  runtimeMode: WalletRuntimeMode;
  startupState: WalletStartupState;
  authState: WalletAuthState;
}

export const ONLINE_BOOT_STATE: ConnectionGateState = Object.freeze({
  runtimeMode: 'online',
  startupState: 'booting',
  authState: 'checking',
});

export function enterPreviewGate(development: boolean): ConnectionGateState {
  return development
    ? { runtimeMode: 'ui_preview', startupState: 'ui_preview', authState: 'checking' }
    : { ...ONLINE_BOOT_STATE };
}

export function enterDemoGate(development: boolean): ConnectionGateState {
  return development
    ? { runtimeMode: 'demo', startupState: 'demo', authState: 'checking' }
    : { ...ONLINE_BOOT_STATE };
}

export function connectionErrorGate(): ConnectionGateState {
  return { runtimeMode: 'online', startupState: 'connection_error', authState: 'checking' };
}

export function connectedUnauthenticatedGate(): ConnectionGateState {
  return { runtimeMode: 'online', startupState: 'connected_unauthenticated', authState: 'authentication_required' };
}

export function authenticatedGate(): ConnectionGateState {
  return { runtimeMode: 'online', startupState: 'authenticated', authState: 'authenticated' };
}

export function canRenderWalletUi(state: Pick<ConnectionGateState, 'runtimeMode' | 'startupState'>): boolean {
  return state.runtimeMode === 'ui_preview' || state.runtimeMode === 'demo' || state.startupState === 'authenticated';
}

export function shouldRunWalletServerGate(runtimeMode: WalletRuntimeMode): boolean {
  return runtimeMode === 'online';
}

export class BootstrapCoordinator {
  private inFlight: Promise<void> | null = null;
  private generation = 0;

  cancelPendingWrites(): void {
    this.generation += 1;
  }

  run(task: (isCurrent: () => boolean) => Promise<void>): Promise<void> {
    if (this.inFlight) return this.inFlight;
    const generation = this.generation;
    const isCurrent = () => generation === this.generation;
    const promise = task(isCurrent).finally(() => {
      if (this.inFlight === promise) this.inFlight = null;
    });
    this.inFlight = promise;
    return promise;
  }
}
