import { probeWalletServer } from '@/api/client';

export interface ConnectivityService {
  check(signal?: AbortSignal): Promise<void>;
}

export class WalletConnectivityService implements ConnectivityService {
  async check(signal?: AbortSignal): Promise<void> {
    await probeWalletServer(signal);
  }
}

export const connectivityService = new WalletConnectivityService();
