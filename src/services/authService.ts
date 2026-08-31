import { secureSessionStore, type SecureSessionStore } from '@/security/sessionStore';
import type { AuthSession } from '@/api/types';

export class AuthService {
  constructor(private readonly sessions: SecureSessionStore = secureSessionStore) {}

  async getSession(): Promise<AuthSession | null> {
    return this.sessions.getSession();
  }

  async logout(): Promise<void> {
    await this.sessions.clearSession();
  }
}

export const authService = new AuthService();
