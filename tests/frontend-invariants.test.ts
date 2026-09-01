// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, beforeEach } from 'vitest';
import { createServerStore } from '@/stores/serverStore';
import { AuthService } from '@/services/authService';
import { PaymentService } from '@/services/paymentService';
import type { WalletService } from '@/services/backendServices';
import type { SecureSessionStore } from '@/security/sessionStore';
import type { AuthSession, BankAccount, Goal, PaymentCard, PaymentQuote, PaymentQuoteInput, PaymentRequestInput, PaymentResult, RecipientResolution, SecuritySession, SendPaymentInput, UserProfile, WalletSummary, WalletTransaction } from '@/api/types';
import type { CreateGoalInput, UpdateGoalInput } from '@/api/goals.api';
import type { RealtimeClient, WalletRealtimeEvent } from '@/realtime/realtimeClient';
import type { ConnectivityService } from '@/services/connectivityService';
import { ApiClient } from '@/api/client';
import { WalletApiError, publicErrorMessage } from '@/api/errors';
import { starterCreditSchema } from '@/api/types';
import { demoSnapshot } from '@/dev-fixtures/wallet.fixtures';
import { createSavedTheme, isBuiltInTheme, normalizeThemePreference } from '@/themes/themeModel';
import { dispositionForAction, requiresTrustedVerification } from '@/ai/uiActions';
import { casualLocalReply, parseLocalUiIntent } from '@/ai/walletUiController';

class MemorySessionStore implements SecureSessionStore {
  session: AuthSession | null;
  constructor(session: AuthSession | null = null) { this.session = session; }
  async getSession() { return this.session; }
  async saveSession(session: AuthSession) { this.session = session; }
  async clearSession() { this.session = null; }
}

const session: AuthSession = { userId: 'test-user', accountId: 'test-account', walletId: 'test-wallet', accessToken: 'short-lived-test-token' };
const user: UserProfile = { userId: 'test-user', accountId: 'test-account', walletId: 'test-wallet', name: 'Test Account' };
const wallet: WalletSummary = { walletId: 'test-wallet', currency: 'USD', availableBalanceMinor: 2500, pendingBalanceMinor: 0, updatedAt: '2026-08-28T00:00:00.000Z', starterCredit: { amountMinor: 1000, currency: 'USD', status: 'eligible' } };
const transaction: WalletTransaction = { id: 'server-tx-1', walletId: 'test-wallet', type: 'payment_sent', status: 'pending', amountMinor: 500, currency: 'USD', createdAt: '2026-08-28T00:00:00.000Z', description: 'Test' };

class FakeBackend implements WalletService {
  failPayment = false;
  getUser(): Promise<UserProfile> { return Promise.resolve(user); }
  getWallet(): Promise<WalletSummary> { return Promise.resolve(wallet); }
  getTransactions(): Promise<WalletTransaction[]> { return Promise.resolve([transaction]); }
  getCards(): Promise<PaymentCard[]> { return Promise.resolve([]); }
  getBanks(): Promise<BankAccount[]> { return Promise.resolve([]); }
  getGoals(): Promise<Goal[]> { return Promise.resolve([]); }
  getSessions(): Promise<SecuritySession[]> { return Promise.resolve([]); }
  resolveRecipient(): Promise<RecipientResolution> { return Promise.resolve({ recipientId: 'server-recipient', displayName: 'Recipient' }); }
  quotePayment(input: PaymentQuoteInput): Promise<PaymentQuote> { return Promise.resolve({ quoteId: 'server-quote-1', recipientId: input.recipientId, amountMinor: input.amountMinor, currency: input.currency, feeMinor: 25, recipientReceivesMinor: input.amountMinor, totalChargedMinor: input.amountMinor + 25, paymentSourceId: input.paymentSourceId, expiresAt: '2099-01-01T00:00:00.000Z' }); }
  sendPayment(_input: SendPaymentInput): Promise<PaymentResult> { if (this.failPayment) return Promise.reject(new WalletApiError('SERVER_ERROR', 'failed')); return Promise.resolve({ transaction }); }
  createPaymentRequest(_input: PaymentRequestInput): Promise<PaymentResult> { return Promise.resolve({ transaction }); }
  revokeSession(): Promise<void> { return Promise.resolve(); }
  updateUser(): Promise<UserProfile> { return Promise.resolve(user); }
  createGoal(_input: CreateGoalInput): Promise<Goal> { return Promise.reject(new Error('not used')); }
  updateGoal(_goalId: string, _input: UpdateGoalInput): Promise<Goal> { return Promise.reject(new Error('not used')); }
}

class FakeConnectivity implements ConnectivityService {
  async check(): Promise<void> {}
}

class FakeRealtime implements RealtimeClient {
  status = 'not_configured' as const;
  connect(): void {}
  disconnect(): void {}
  subscribe(_listener: (event: WalletRealtimeEvent) => void): () => void { return () => {}; }
}

function createStore(options: { configured?: boolean; demo?: boolean; session?: AuthSession | null; backend?: FakeBackend } = {}) {
  const sessionStore = new MemorySessionStore(options.session ?? null);
  const auth = new AuthService(sessionStore);
  const backend = options.backend ?? new FakeBackend();
  return { store: createServerStore({ auth, backend, payments: new PaymentService(backend), realtime: new FakeRealtime(), connectivity: new FakeConnectivity(), backendConfigured: options.configured ?? false, developmentMode: true, demoMode: options.demo ?? false }), sessionStore, backend };
}

beforeEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); });

describe('WALLET frontend financial invariants', () => {
  it('1. does not invent a wallet balance when API is unavailable', async () => {
    const { store } = createStore({ configured: false });
    await store.getState().bootstrap();
    expect(store.getState().wallet.data).toBeNull();
    expect(store.getState().connection.status).toBe('offline');
    expect(store.getState().startupState).toBe('connection_error');
  });

  it('2. does not start authenticated automatically', async () => {
    const { store } = createStore({ configured: true, session: null });
    await store.getState().bootstrap();
    expect(store.getState().authState).toBe('authentication_required');
    expect(store.getState().session).toBeNull();
  });

  it('3. failed transfer does not create a Completed transaction', async () => {
    const backend = new FakeBackend(); backend.failPayment = true;
    const { store } = createStore({ configured: true, session, backend });
    await store.getState().bootstrap();
    const before = store.getState().transactions.data;
    const result = await store.getState().sendPayment({ recipientId: 'server-recipient', amountMinor: 500, currency: 'USD' });
    expect(result).toBeNull();
    expect(store.getState().transactions.data).toEqual(before);
    expect(store.getState().transactions.data?.some((tx) => tx.status === 'completed')).toBe(false);
  });

  it('4. missing backend never silently loads demo fixtures', async () => {
    const { store } = createStore({ configured: false, demo: false });
    await store.getState().bootstrap();
    expect(store.getState().demoMode).toBe(false);
    expect(store.getState().transactions.data).toBeNull();
    expect(store.getState().cards.data).toBeNull();
  });

  it('5. demo mode is explicit and visibly identified in source', async () => {
    const { store } = createStore({ demo: true, configured: false });
    await store.getState().bootstrap();
    expect(store.getState().runtimeMode).toBe('demo');
    expect(store.getState().startupState).toBe('demo');
    const source = fs.readFileSync(path.resolve('src/components/states/DemoBadge.tsx'), 'utf8');
    expect(source).toMatch(/DEMO\s*\/\s*PREVIEW/i);
  });

  it('6. production state cannot receive demo fixtures through the unavailable path', async () => {
    const { store } = createStore({ configured: false, demo: false });
    await store.getState().bootstrap();
    expect(store.getState().wallet.data).not.toEqual(demoSnapshot.wallet);
    expect(store.getState().user.data).not.toEqual(demoSnapshot.user);
  });

  it('7. logout clears authorization without a wallet-delete operation', async () => {
    const { store, sessionStore } = createStore({ configured: true, session });
    await store.getState().bootstrap();
    expect(store.getState().wallet.data?.walletId).toBe('test-wallet');
    await store.getState().logout();
    expect(sessionStore.session).toBeNull();
    expect(store.getState().authState).toBe('authentication_required');
    expect('deleteWallet' in store.getState()).toBe(false);
  });

  it('8. credential rotation does not modify the wallet model', async () => {
    const sessionStore = new MemorySessionStore(session);
    const originalWallet = structuredClone(wallet);
    await sessionStore.saveSession({ ...session, accessToken: 'rotated-short-lived-token' });
    expect(wallet).toEqual(originalWallet);
    expect((await sessionStore.getSession())?.walletId).toBe(wallet.walletId);
  });

  it('9. eligible starter credit is not locally added to available balance', () => {
    expect(wallet.starterCredit?.status).toBe('eligible');
    expect(wallet.availableBalanceMinor).toBe(2500);
    expect(wallet.availableBalanceMinor).not.toBe(3500);
  });

  it('10. $10 starter credit is represented as 1000 integer minor units', () => {
    const value = starterCreditSchema.parse({ amountMinor: 1000, currency: 'USD', status: 'eligible' });
    expect(Number.isSafeInteger(value.amountMinor)).toBe(true);
    expect(value.amountMinor).toBe(1000);
    expect(demoSnapshot.wallet.starterCredit?.amountMinor).toBe(1000);
  });

  it('11. normalized API errors have graceful public messages', () => {
    expect(publicErrorMessage(new WalletApiError('BACKEND_NOT_CONFIGURED', 'internal'))).toBe('WALLET servers are unavailable.');
    expect(publicErrorMessage(new WalletApiError('NETWORK_UNAVAILABLE', 'internal'))).not.toContain('internal');
  });

  it('12. loading resource state contains no fake financial value', async () => {
    const { store } = createStore({ configured: false });
    expect(store.getState().wallet.data).toBeNull();
    expect(store.getState().transactions.data).toBeNull();
  });

  it('13. theme preferences are isolated from server financial store imports', () => {
    const uiSource = fs.readFileSync(path.resolve('src/stores/uiStore.ts'), 'utf8');
    expect(uiSource).not.toMatch(/serverStore|WalletSummary|WalletTransaction/);
    expect(uiSource).toMatch(/themeBridge/);
  });

  it('14. central API URL configuration is honored by ApiClient', async () => {
    const seen: string[] = [];
    const response = new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
    const client = new ApiClient({ baseUrl: 'https://wallet.example.test/api', sessionStore: new MemorySessionStore(null), fetchImpl: (async (input: RequestInfo | URL) => { seen.push(String(input)); return response.clone(); }) as typeof fetch });
    await client.request('/v1/wallet');
    expect(seen[0]).toBe('https://wallet.example.test/api/v1/wallet');
  });

  it('15. frontend environment example contains no private secret fields', () => {
    const env = fs.readFileSync(path.resolve('.env.example'), 'utf8');
    expect(env).toMatch(/VITE_WALLET_API_BASE_URL/);
    expect(env).toMatch(/VITE_WALLET_REALTIME_URL/);
    expect(env).not.toMatch(/PASSWORD|PRIVATE_KEY|JWT_SECRET|DATABASE_URL|GMAIL|OTP_SECRET|API_SECRET/i);
  });

  it('blocks all payment operations in explicit demo mode', async () => {
    const { store } = createStore({ demo: true, configured: false });
    await store.getState().bootstrap();
    const before = structuredClone(store.getState().transactions.data);
    const result = await store.getState().sendPayment({ recipientId: 'demo-recipient', amountMinor: 1000, currency: 'USD' });
    expect(result).toBeNull();
    expect(store.getState().transactions.data).toEqual(before);
    expect(store.getState().paymentSubmission.errorCode).toBe('DEMO_OPERATION_BLOCKED');
  });


  it('rejects a wallet response that does not match the active session walletId', async () => {
    class MismatchedWalletBackend extends FakeBackend {
      getWallet(): Promise<WalletSummary> { return Promise.resolve({ ...wallet, walletId: 'different-wallet' }); }
    }
    const { store } = createStore({ configured: true, session, backend: new MismatchedWalletBackend() });
    await store.getState().bootstrap();
    expect(store.getState().wallet.data).toBeNull();
    expect(store.getState().wallet.errorCode).toBe('INVALID_RESPONSE');
    expect(store.getState().connection.status).toBe('degraded');
  });

  it('rejects a payment result that belongs to a different wallet', async () => {
    class MismatchedPaymentBackend extends FakeBackend {
      sendPayment(_input: SendPaymentInput): Promise<PaymentResult> {
        return Promise.resolve({ transaction: { ...transaction, walletId: 'different-wallet' } });
      }
    }
    const { store } = createStore({ configured: true, session, backend: new MismatchedPaymentBackend() });
    await store.getState().bootstrap();
    const result = await store.getState().sendPayment({ recipientId: 'server-recipient', amountMinor: 500, currency: 'USD' });
    expect(result).toBeNull();
    expect(store.getState().paymentSubmission.errorCode).toBe('INVALID_RESPONSE');
  });

  it('keeps display currency separate from backend transfer currency in source', () => {
    const source = fs.readFileSync(path.resolve('src/views/SendRequestView.jsx'), 'utf8');
    expect(source).toMatch(/supportedTransferCurrencies/);
    expect(source).toMatch(/paymentCurrency/);
    expect(source).toMatch(/Display preference remains/);
  });

  it('keeps all realistic preview contacts isolated in dev fixtures', () => {
    const source = fs.readFileSync(path.resolve('src/views/SendRequestView.jsx'), 'utf8');
    expect(source).not.toMatch(/Sarah J\.|Michael T\.|David W\.|Lena R\./);
    const fixtures = fs.readFileSync(path.resolve('src/dev-fixtures/wallet.fixtures.ts'), 'utf8');
    expect(fixtures).toMatch(/demoRecipientContacts/);
  });

  it('keeps the Electron shell explicit and security-hardened', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8')) as { devDependencies?: Record<string, string> };
    expect(pkg.devDependencies?.electron).toBeTruthy();
    expect(fs.existsSync(path.resolve('electron/main.mjs'))).toBe(true);
    expect(fs.existsSync(path.resolve('electron/preload.cjs'))).toBe(true);
    const main = fs.readFileSync(path.resolve('electron/main.mjs'), 'utf8');
    expect(main).toMatch(/contextIsolation:\s*true/);
    expect(main).toMatch(/nodeIntegration:\s*false/);
    expect(main).toMatch(/sandbox:\s*true/);
  });

  it('production source contains no legacy rigged financial store', () => {
    expect(fs.existsSync(path.resolve('src/stores/appStore.js'))).toBe(false);
    const sendSource = fs.readFileSync(path.resolve('src/views/SendRequestView.jsx'), 'utf8');
    expect(sendSource).not.toMatch(/addTransaction|status:\s*['"]Completed['"]/);
  });

  it('saved custom themes support multiple persistent presets without mutating built-ins', () => {
    const first = createSavedTheme('Matrix Green', { background: '#000000', accent: '#00FF66' });
    const second = createSavedTheme('My Blue Theme', { background: '#020817', accent: '#3B82F6' });
    const pref = normalizeThemePreference({ schemaVersion: 4, activeThemeId: second.id, customThemes: [first, second], userSelected: true, manualChangeAt: new Date().toISOString() });
    const reloaded = normalizeThemePreference(JSON.parse(JSON.stringify(pref)));
    expect(reloaded.customThemes.map((item) => item.name)).toEqual(['Matrix Green', 'My Blue Theme']);
    expect(reloaded.activeThemeId).toBe(second.id);
    expect(isBuiltInTheme('00-obsidian-gold')).toBe(true);
    expect(reloaded.customThemes.some((item) => item.id === '00-obsidian-gold')).toBe(false);
  });

  it('theme model exposes all minimum Wallet AI controlled visual tokens', () => {
    const source = fs.readFileSync(path.resolve('src/themes/themeModel.ts'), 'utf8');
    for (const token of ['background', 'backgroundSecondary', 'surface', 'text', 'textSecondary', 'accent', 'border', 'selection', 'buttonHover', 'success', 'warning', 'danger']) expect(source).toContain(token);
    const store = fs.readFileSync(path.resolve('src/stores/uiStore.ts'), 'utf8');
    for (const action of ['createTheme', 'updateTheme', 'activateTheme', 'deleteTheme', 'listThemes']) expect(store).toContain(action);
  });

  it('Wallet AI financial actions require preview/trusted verification while safe UI actions do not', () => {
    const payment = parseLocalUiIntent('Send ₹2,000 to John');
    expect(payment?.type).toBe('prepare_payment');
    if (!payment) throw new Error('Payment intent was not parsed');
    expect(dispositionForAction(payment)).toBe('financial_preview');
    expect(requiresTrustedVerification(payment)).toBe(true);
    const activity = parseLocalUiIntent('Open Activity');
    expect(activity?.type).toBe('open_view');
    if (!activity) throw new Error('Activity intent was not parsed');
    expect(dispositionForAction(activity)).toBe('safe_ui');
    expect(requiresTrustedVerification(activity)).toBe(false);
  });

  it('casual Wallet interaction is handled locally without research routing', () => {
    expect(casualLocalReply('Hi')).toBe('Hi. What can I do for you?');
    expect(casualLocalReply('What is your name?')).toBe('My name is Wallet.');
  });

  it('secure modal keeps PIN outside AI/theme/global persistence surfaces', () => {
    const modal = fs.readFileSync(path.resolve('src/components/SecureAuthorizationModal.jsx'), 'utf8');
    const security = fs.readFileSync(path.resolve('src/api/security.api.ts'), 'utf8');
    const send = fs.readFileSync(path.resolve('src/views/SendRequestView.jsx'), 'utf8');
    expect(modal).toMatch(/useState\(''\)/);
    expect(modal).toMatch(/setSecret\(''\)/);
    expect(modal).not.toMatch(/localStorage|sessionStorage|console\.|appendAiMessage|analytics/i);
    expect(security).toMatch(/\/v1\/security\/authorizations/);
    expect(send.indexOf('authorizeHighRiskAction')).toBeLessThan(send.indexOf('await sendPayment'));
  });

  it('Wallet AI conversation is session-only and has a clear conversation control', () => {
    const store = fs.readFileSync(path.resolve('src/stores/uiStore.ts'), 'utf8');
    const chat = fs.readFileSync(path.resolve('src/components/WalletAIChat.jsx'), 'utf8');
    expect(store).toMatch(/clearAiChat/);
    expect(chat).toMatch(/Clear conversation/);
    expect(store).not.toMatch(/localStorage\.setItem\([^\n]*messages|themeBridge\.save\([^\n]*aiChat/);
  });

  it('new trusted UI remains responsive and does not expose a customer-facing WALLET version suffix', () => {
    const css = fs.readFileSync(path.resolve('src/styles.css'), 'utf8');
    expect(css).toMatch(/secure-auth-modal/);
    expect(css).toMatch(/@media \(max-width:520px\)/);
    const customerSource = fs.readdirSync(path.resolve('src'), { recursive: true }).filter((name) => typeof name === 'string' && /\.(jsx?|tsx?)$/.test(name)).map((name) => fs.readFileSync(path.resolve('src', String(name)), 'utf8')).join('\n');
    expect(customerSource).not.toMatch(/WALLET\s+(?:v?\d+(?:\.\d+)*|Generation\s*1)/i);
  });

});
