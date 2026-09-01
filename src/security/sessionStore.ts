import { authSessionSchema, type AuthSession } from '@/api/types';

export interface SecureSessionStore {
  getSession(): Promise<AuthSession | null>;
  saveSession(session: AuthSession): Promise<void>;
  clearSession(): Promise<void>;
}

const SESSION_KEY = 'wallet-development-auth-session-v1';

class BrowserDevelopmentSessionStore implements SecureSessionStore {
  private memorySession: AuthSession | null = null;

  async getSession(): Promise<AuthSession | null> {
    if (!import.meta.env.DEV) return this.memorySession;
    try {
      const raw = window.sessionStorage.getItem(SESSION_KEY);
      if (!raw) return this.memorySession;
      const parsed = authSessionSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        window.sessionStorage.removeItem(SESSION_KEY);
        return null;
      }
      this.memorySession = parsed.data;
      return parsed.data;
    } catch {
      return this.memorySession;
    }
  }

  async saveSession(session: AuthSession): Promise<void> {
    const parsed = authSessionSchema.parse(session);
    this.memorySession = parsed;
    if (import.meta.env.DEV) window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(parsed));
  }

  async clearSession(): Promise<void> {
    this.memorySession = null;
    if (import.meta.env.DEV) window.sessionStorage.removeItem(SESSION_KEY);
  }
}

export const secureSessionStore: SecureSessionStore = new BrowserDevelopmentSessionStore();
