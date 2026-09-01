import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { runtimeConfig } from '@/config/runtime';
import { authService, type AuthService } from '@/services/authService';
import { apiWalletService, type WalletService } from '@/services/backendServices';
import type { CreateGoalInput, UpdateGoalInput } from '@/api/goals.api';
import { paymentService, type PaymentService, type PaymentDraft, type PaymentQuoteDraft } from '@/services/paymentService';
import { realtimeClient, type RealtimeClient, type WalletRealtimeEvent } from '@/realtime/realtimeClient';
import { WalletApiError, isWalletApiError, publicErrorMessage } from '@/api/errors';
import { assertPaymentBelongsToSession, assertServerIdentityConsistency } from '@/services/serverStateValidator';
import type { AuthSession, BankAccount, Goal, PaymentCard, PaymentQuote, PaymentResult, RecipientResolution, SecuritySession, UserProfile, UserProfileUpdate, WalletSummary, WalletTransaction } from '@/api/types';
import { setUiPreviewActive } from '@/runtime/uiPreview';
import { connectivityService, type ConnectivityService } from '@/services/connectivityService';
import { BootstrapCoordinator, authenticatedGate, connectedUnauthenticatedGate, connectionErrorGate, enterDemoGate, enterPreviewGate, ONLINE_BOOT_STATE, shouldRunWalletServerGate, type WalletAuthState, type WalletRuntimeMode, type WalletStartupState } from '@/runtime/connectionState';

export type ResourceStatus = 'idle' | 'loading' | 'success' | 'empty' | 'error' | 'offline';
export type ConnectionStatus = 'not_configured' | 'connecting' | 'connected' | 'degraded' | 'offline' | 'authentication_required';
export type AuthState = WalletAuthState;
export type RuntimeMode = WalletRuntimeMode;
export type StartupState = WalletStartupState;

export interface ResourceState<T> {
  status: ResourceStatus;
  data: T | null;
  error: string;
  errorCode?: string;
  updatedAt?: string;
  stale?: boolean;
}

export interface ConnectionState {
  status: ConnectionStatus;
  message: string;
  lastChangedAt: string;
}

export interface ServerStoreDependencies {
  auth: AuthService;
  backend: WalletService;
  payments: PaymentService;
  realtime: RealtimeClient;
  connectivity: ConnectivityService;
  demoMode: boolean;
  backendConfigured: boolean;
  developmentMode: boolean;
}

export interface ServerState {
  initialized: boolean;
  demoMode: boolean;
  runtimeMode: RuntimeMode;
  startupState: StartupState;
  retrying: boolean;
  authState: AuthState;
  session: AuthSession | null;
  connection: ConnectionState;
  user: ResourceState<UserProfile>;
  wallet: ResourceState<WalletSummary>;
  transactions: ResourceState<WalletTransaction[]>;
  cards: ResourceState<PaymentCard[]>;
  banks: ResourceState<BankAccount[]>;
  goals: ResourceState<Goal[]>;
  sessions: ResourceState<SecuritySession[]>;
  recipientResolution: ResourceState<RecipientResolution>;
  paymentQuote: ResourceState<PaymentQuote>;
  paymentSubmission: ResourceState<PaymentResult>;
  bootstrap(): Promise<void>;
  retry(): Promise<void>;
  enterPreview(): void;
  exitPreview(): Promise<void>;
  refreshFinancialState(): Promise<void>;
  resolveRecipient(query: string, signal?: AbortSignal): Promise<RecipientResolution | null>;
  quotePayment(draft: PaymentQuoteDraft, signal?: AbortSignal): Promise<PaymentQuote | null>;
  clearPaymentQuote(): void;
  sendPayment(draft: PaymentDraft, signal?: AbortSignal): Promise<PaymentResult | null>;
  requestPayment(draft: PaymentDraft, signal?: AbortSignal): Promise<PaymentResult | null>;
  updateUser(input: UserProfileUpdate): Promise<boolean>;
  revokeSession(sessionId: string): Promise<boolean>;
  createGoal(input: CreateGoalInput): Promise<boolean>;
  updateGoal(goalId: string, input: UpdateGoalInput): Promise<boolean>;
  logout(): Promise<void>;
  handleRealtime(event: WalletRealtimeEvent): void;
}

const now = () => new Date().toISOString();
const emptyResource = <T>(): ResourceState<T> => ({ status: 'idle', data: null, error: '' });
const loadingResource = <T>(previous: ResourceState<T>): ResourceState<T> => ({ ...previous, status: 'loading', error: '', errorCode: undefined });
const successResource = <T>(data: T): ResourceState<T> => {
  const empty = Array.isArray(data) && data.length === 0;
  return { status: empty ? 'empty' : 'success', data, error: '', updatedAt: now() };
};
const failureResource = <T>(error: unknown, previous?: ResourceState<T>): ResourceState<T> => {
  const offline = isWalletApiError(error) && error.code === 'NETWORK_UNAVAILABLE';
  return { status: offline ? 'offline' : 'error', data: offline ? (previous?.data ?? null) : null, error: publicErrorMessage(error), errorCode: isWalletApiError(error) ? error.code : 'UNKNOWN', updatedAt: offline ? previous?.updatedAt : now(), stale: offline && previous?.data !== null && previous?.data !== undefined };
};

function connection(status: ConnectionStatus, message: string): ConnectionState {
  return { status, message, lastChangedAt: now() };
}

function deriveConnectionFromFailures(failures: unknown[]): ConnectionState {
  const unavailableCodes = new Set(['NETWORK_UNAVAILABLE', 'TIMEOUT', 'SERVER_ERROR']);
  if (failures.length > 0 && failures.every((error) => isWalletApiError(error) && unavailableCodes.has(error.code))) return connection('offline', 'WALLET servers are unavailable.');
  if (failures.length) return connection('degraded', 'Some WALLET services are unavailable.');
  return connection('connected', 'Connected to WALLET servers.');
}

export function createServerStore(dependencies: Partial<ServerStoreDependencies> = {}): UseBoundStore<StoreApi<ServerState>> {
  const deps: ServerStoreDependencies = {
    auth: dependencies.auth ?? authService,
    backend: dependencies.backend ?? apiWalletService,
    payments: dependencies.payments ?? paymentService,
    realtime: dependencies.realtime ?? realtimeClient,
    connectivity: dependencies.connectivity ?? connectivityService,
    developmentMode: dependencies.developmentMode ?? import.meta.env.DEV,
    demoMode: (dependencies.developmentMode ?? import.meta.env.DEV) && (dependencies.demoMode ?? runtimeConfig.demoMode),
    backendConfigured: dependencies.backendConfigured ?? runtimeConfig.backendConfigured,
  };

  let unsubscribeRealtime: (() => void) | null = null;
  const bootstrapCoordinator = new BootstrapCoordinator();

  return create<ServerState>((set, get) => ({
    initialized: false,
    demoMode: deps.demoMode,
    ...ONLINE_BOOT_STATE,
    retrying: false,
    session: null,
    connection: connection('connecting', 'Checking WALLET servers…'),
    user: emptyResource<UserProfile>(),
    wallet: emptyResource<WalletSummary>(),
    transactions: emptyResource<WalletTransaction[]>(),
    cards: emptyResource<PaymentCard[]>(),
    banks: emptyResource<BankAccount[]>(),
    goals: emptyResource<Goal[]>(),
    sessions: emptyResource<SecuritySession[]>(),
    recipientResolution: emptyResource<RecipientResolution>(),
    paymentQuote: emptyResource<PaymentQuote>(),
    paymentSubmission: emptyResource<PaymentResult>(),

    async bootstrap() {
      if (!shouldRunWalletServerGate(get().runtimeMode)) return;
      return bootstrapCoordinator.run(async (isCurrent) => {
        if (!shouldRunWalletServerGate(get().runtimeMode)) return;
        setUiPreviewActive(false);

        if (deps.developmentMode && deps.demoMode) {
          const { demoSnapshot } = await import('@/dev-fixtures/wallet.fixtures');
          if (!isCurrent()) return;
          set({
            initialized: true,
            ...enterDemoGate(true),
            session: null,
            connection: connection('not_configured', 'DEMO mode · WALLET servers are not used.'),
            user: successResource(demoSnapshot.user),
            wallet: successResource(demoSnapshot.wallet),
            transactions: successResource(demoSnapshot.transactions),
            cards: successResource(demoSnapshot.cards),
            banks: successResource(demoSnapshot.banks),
            goals: successResource(demoSnapshot.goals),
            sessions: successResource(demoSnapshot.sessions),
            recipientResolution: emptyResource<RecipientResolution>(),
            paymentQuote: emptyResource<PaymentQuote>(),
            paymentSubmission: emptyResource<PaymentResult>(),
          });
          return;
        }

        const keepConnectionSurface = get().initialized && get().startupState === 'connection_error';
        if (keepConnectionSurface) set({ connection: connection('connecting', 'Checking WALLET servers…') });
        else set({ initialized: false, ...ONLINE_BOOT_STATE, connection: connection('connecting', 'Checking WALLET servers…') });
        if (!deps.backendConfigured) {
          if (!isCurrent()) return;
          set({ initialized: true, ...connectionErrorGate(), session: null, connection: connection('offline', 'WALLET servers are unavailable.') });
          return;
        }

        try {
          await deps.connectivity.check();
        } catch {
          if (!isCurrent() || !shouldRunWalletServerGate(get().runtimeMode)) return;
          set({ initialized: true, ...connectionErrorGate(), session: null, connection: connection('offline', 'WALLET servers are unavailable.') });
          return;
        }
        if (!isCurrent() || !shouldRunWalletServerGate(get().runtimeMode)) return;

        const session = await deps.auth.getSession();
        if (!isCurrent() || !shouldRunWalletServerGate(get().runtimeMode)) return;
        if (!session) {
          set({ initialized: true, ...connectedUnauthenticatedGate(), session: null, connection: connection('authentication_required', 'WALLET servers are available. Sign in to continue.') });
          return;
        }

        set({ session, ...authenticatedGate(), connection: connection('connecting', 'Loading WALLET…') });
        await get().refreshFinancialState();
        if (!isCurrent() || !shouldRunWalletServerGate(get().runtimeMode)) return;
        if (get().startupState === 'authenticated') {
          unsubscribeRealtime?.();
          unsubscribeRealtime = deps.realtime.subscribe(get().handleRealtime);
          deps.realtime.connect(session.accessToken);
        }
        set({ initialized: true });
      });
    },

    async retry() {
      if (!shouldRunWalletServerGate(get().runtimeMode) || get().retrying) return;
      set({ retrying: true });
      try { await get().bootstrap(); }
      finally { if (shouldRunWalletServerGate(get().runtimeMode)) set({ retrying: false }); }
    },

    enterPreview() {
      if (!deps.developmentMode) return;
      bootstrapCoordinator.cancelPendingWrites();
      setUiPreviewActive(true);
      deps.realtime.disconnect();
      unsubscribeRealtime?.();
      unsubscribeRealtime = null;
      set({
        initialized: true,
        ...enterPreviewGate(true),
        retrying: false,
        session: null,
        connection: connection('offline', 'UI PREVIEW · WALLET servers are not connected.'),
        user: { status: 'empty', data: null, error: '' },
        wallet: { status: 'empty', data: null, error: '' },
        transactions: { status: 'empty', data: [], error: '' },
        cards: { status: 'empty', data: [], error: '' },
        banks: { status: 'empty', data: [], error: '' },
        goals: { status: 'empty', data: [], error: '' },
        sessions: { status: 'empty', data: [], error: '' },
        recipientResolution: emptyResource<RecipientResolution>(),
        paymentQuote: emptyResource<PaymentQuote>(),
        paymentSubmission: emptyResource<PaymentResult>(),
      });
    },

    async exitPreview() {
      if (get().runtimeMode !== 'ui_preview') return;
      bootstrapCoordinator.cancelPendingWrites();
      setUiPreviewActive(false);
      set({ initialized: false, ...ONLINE_BOOT_STATE, retrying: false, session: null, connection: connection('connecting', 'Checking WALLET servers…') });
      await get().bootstrap();
    },

    async refreshFinancialState() {
      if (deps.demoMode || get().runtimeMode === 'ui_preview') return;
      if (!deps.backendConfigured) {
        set({ initialized: true, ...connectionErrorGate(), session: null, connection: connection('offline', 'WALLET servers are unavailable.') });
        return;
      }
      const session = get().session ?? await deps.auth.getSession();
      if (!session) {
        set({ ...connectedUnauthenticatedGate(), session: null, connection: connection('authentication_required', 'WALLET servers are available. Sign in to continue.') });
        return;
      }

      const previous = get();
      set((state) => ({
        connection: connection('connecting', 'Refreshing WALLET…'),
        user: loadingResource(state.user),
        wallet: loadingResource(state.wallet),
        transactions: loadingResource(state.transactions),
        cards: loadingResource(state.cards),
        banks: loadingResource(state.banks),
        goals: loadingResource(state.goals),
        sessions: loadingResource(state.sessions),
      }));

      const tasks = [
        deps.backend.getUser(),
        deps.backend.getWallet(),
        deps.backend.getTransactions(),
        deps.backend.getCards(),
        deps.backend.getBanks(),
        deps.backend.getGoals(),
        deps.backend.getSessions(),
      ] as const;
      const results = await Promise.allSettled(tasks);
      const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected').map((result) => result.reason);
      if (failures.some((error) => isWalletApiError(error) && error.code === 'UNAUTHORIZED')) {
        await deps.auth.logout();
        deps.realtime.disconnect();
        set({
          session: null,
          ...connectedUnauthenticatedGate(),
          connection: connection('authentication_required', 'Your session expired. Sign in to continue.'),
          user: emptyResource<UserProfile>(), wallet: emptyResource<WalletSummary>(), transactions: emptyResource<WalletTransaction[]>(), cards: emptyResource<PaymentCard[]>(), banks: emptyResource<BankAccount[]>(), goals: emptyResource<Goal[]>(), sessions: emptyResource<SecuritySession[]>(),
        });
        return;
      }

      try {
        assertServerIdentityConsistency(session, {
          user: results[0].status === 'fulfilled' ? results[0].value : undefined,
          wallet: results[1].status === 'fulfilled' ? results[1].value : undefined,
          transactions: results[2].status === 'fulfilled' ? results[2].value : undefined,
          goals: results[5].status === 'fulfilled' ? results[5].value : undefined,
          cards: results[3].status === 'fulfilled' ? results[3].value : undefined,
          banks: results[4].status === 'fulfilled' ? results[4].value : undefined,
          sessions: results[6].status === 'fulfilled' ? results[6].value : undefined,
        });
      } catch (error) {
        set({
          session,
          ...authenticatedGate(),
          connection: connection('degraded', 'Some WALLET services are unavailable.'),
          user: failureResource<UserProfile>(error, previous.user),
          wallet: failureResource<WalletSummary>(error, previous.wallet),
          transactions: failureResource<WalletTransaction[]>(error, previous.transactions),
          cards: failureResource<PaymentCard[]>(error, previous.cards),
          banks: failureResource<BankAccount[]>(error, previous.banks),
          goals: failureResource<Goal[]>(error, previous.goals),
          sessions: failureResource<SecuritySession[]>(error, previous.sessions),
        });
        return;
      }

      const nextConnection = deriveConnectionFromFailures(failures);
      set({
        session,
        ...(nextConnection.status === 'offline' ? connectionErrorGate() : authenticatedGate()),
        connection: nextConnection,
        user: results[0].status === 'fulfilled' ? successResource(results[0].value) : failureResource(results[0].reason, previous.user),
        wallet: results[1].status === 'fulfilled' ? successResource(results[1].value) : failureResource(results[1].reason, previous.wallet),
        transactions: results[2].status === 'fulfilled' ? successResource(results[2].value) : failureResource(results[2].reason, previous.transactions),
        cards: results[3].status === 'fulfilled' ? successResource(results[3].value) : failureResource(results[3].reason, previous.cards),
        banks: results[4].status === 'fulfilled' ? successResource(results[4].value) : failureResource(results[4].reason, previous.banks),
        goals: results[5].status === 'fulfilled' ? successResource(results[5].value) : failureResource(results[5].reason, previous.goals),
        sessions: results[6].status === 'fulfilled' ? successResource(results[6].value) : failureResource(results[6].reason, previous.sessions),
      });
    },

    async resolveRecipient(query, signal) {
      if (!query.trim()) return null;
      if (deps.demoMode || get().runtimeMode === 'ui_preview') {
        set({ recipientResolution: failureResource(new WalletApiError('DEMO_OPERATION_BLOCKED', 'Recipient resolution is disabled in demo/UI Preview mode.')) });
        return null;
      }
      set((state) => ({ recipientResolution: loadingResource(state.recipientResolution) }));
      try {
        const result = await deps.payments.resolveRecipient(query.trim(), signal);
        set({ recipientResolution: successResource(result) });
        return result;
      } catch (error) {
        set({ recipientResolution: failureResource(error) });
        return null;
      }
    },

    async quotePayment(draft, signal) {
      if (deps.demoMode || get().runtimeMode === 'ui_preview') {
        set({ paymentQuote: failureResource(new WalletApiError('DEMO_OPERATION_BLOCKED', 'Payment quotes are disabled in demo/UI Preview mode.')) });
        return null;
      }
      set((state) => ({ paymentQuote: loadingResource(state.paymentQuote) }));
      try {
        const quote = await deps.payments.quote(draft, signal);
        set({ paymentQuote: successResource(quote) });
        return quote;
      } catch (error) {
        set({ paymentQuote: failureResource(error) });
        return null;
      }
    },

    clearPaymentQuote() { set({ paymentQuote: emptyResource<PaymentQuote>() }); },

    async sendPayment(draft, signal) {
      if (deps.demoMode || get().runtimeMode === 'ui_preview') {
        set({ paymentSubmission: failureResource(new WalletApiError('DEMO_OPERATION_BLOCKED', 'Payments are disabled in demo/UI Preview mode.')) });
        return null;
      }
      set((state) => ({ paymentSubmission: loadingResource(state.paymentSubmission) }));
      try {
        const result = await deps.payments.send(draft, signal);
        assertPaymentBelongsToSession(get().session, result.transaction.walletId);
        set({ paymentSubmission: successResource(result), paymentQuote: emptyResource<PaymentQuote>() });
        await get().refreshFinancialState();
        return result;
      } catch (error) {
        set({ paymentSubmission: failureResource(error) });
        return null;
      }
    },

    async requestPayment(draft, signal) {
      if (deps.demoMode || get().runtimeMode === 'ui_preview') {
        set({ paymentSubmission: failureResource(new WalletApiError('DEMO_OPERATION_BLOCKED', 'Payment requests are disabled in demo/UI Preview mode.')) });
        return null;
      }
      set((state) => ({ paymentSubmission: loadingResource(state.paymentSubmission) }));
      try {
        const result = await deps.payments.request(draft, signal);
        assertPaymentBelongsToSession(get().session, result.transaction.walletId);
        set({ paymentSubmission: successResource(result) });
        await get().refreshFinancialState();
        return result;
      } catch (error) {
        set({ paymentSubmission: failureResource(error) });
        return null;
      }
    },

    async updateUser(input) {
      if (deps.demoMode || get().runtimeMode === 'ui_preview') {
        set({ user: failureResource(new WalletApiError('DEMO_OPERATION_BLOCKED', 'Profile mutations are disabled in demo/UI Preview mode.')) });
        return false;
      }
      set((state) => ({ user: loadingResource(state.user) }));
      try {
        const user = await deps.backend.updateUser(input);
        const session = get().session;
        if (session) assertServerIdentityConsistency(session, { user });
        set({ user: successResource(user) });
        return true;
      } catch (error) {
        set({ user: failureResource(error) });
        return false;
      }
    },

    async revokeSession(sessionId) {
      if (deps.demoMode || get().runtimeMode === 'ui_preview') {
        set({ sessions: failureResource(new WalletApiError('DEMO_OPERATION_BLOCKED', 'Session revocation is disabled in demo/UI Preview mode.')) });
        return false;
      }
      try {
        await deps.backend.revokeSession(sessionId);
        const sessions = await deps.backend.getSessions();
        const activeSession = get().session;
        if (activeSession) assertServerIdentityConsistency(activeSession, { sessions });
        set({ sessions: successResource(sessions) });
        return true;
      } catch (error) {
        set({ sessions: failureResource(error) });
        return false;
      }
    },

    async createGoal(input) {
      if (deps.demoMode || get().runtimeMode === 'ui_preview') {
        set({ goals: failureResource(new WalletApiError('DEMO_OPERATION_BLOCKED', 'Goal mutations are disabled in demo/UI Preview mode.')) });
        return false;
      }
      try {
        await deps.backend.createGoal(input);
        const goals = await deps.backend.getGoals();
        const activeSession = get().session;
        if (activeSession) assertServerIdentityConsistency(activeSession, { goals });
        set({ goals: successResource(goals) });
        return true;
      } catch (error) {
        set({ goals: failureResource(error) });
        return false;
      }
    },

    async updateGoal(goalId, input) {
      if (deps.demoMode || get().runtimeMode === 'ui_preview') {
        set({ goals: failureResource(new WalletApiError('DEMO_OPERATION_BLOCKED', 'Goal mutations are disabled in demo/UI Preview mode.')) });
        return false;
      }
      try {
        await deps.backend.updateGoal(goalId, input);
        const goals = await deps.backend.getGoals();
        const activeSession = get().session;
        if (activeSession) assertServerIdentityConsistency(activeSession, { goals });
        set({ goals: successResource(goals) });
        return true;
      } catch (error) {
        set({ goals: failureResource(error) });
        return false;
      }
    },

    async logout() {
      setUiPreviewActive(false);
      deps.realtime.disconnect();
      unsubscribeRealtime?.();
      unsubscribeRealtime = null;
      await deps.auth.logout();
      set({
        session: null,
        ...(deps.backendConfigured ? connectedUnauthenticatedGate() : connectionErrorGate()),
        retrying: false,
        connection: deps.backendConfigured ? connection('authentication_required', 'WALLET servers are available. Sign in to continue.') : connection('offline', 'WALLET servers are unavailable.'),
        user: emptyResource<UserProfile>(),
        wallet: emptyResource<WalletSummary>(),
        transactions: emptyResource<WalletTransaction[]>(),
        cards: emptyResource<PaymentCard[]>(),
        banks: emptyResource<BankAccount[]>(),
        goals: emptyResource<Goal[]>(),
        sessions: emptyResource<SecuritySession[]>(),
        recipientResolution: emptyResource<RecipientResolution>(),
        paymentQuote: emptyResource<PaymentQuote>(),
        paymentSubmission: emptyResource<PaymentResult>(),
      });
    },

    handleRealtime(event) {
      if (deps.demoMode || get().runtimeMode === 'ui_preview') return;
      switch (event.event) {
        case 'wallet.balance.updated':
        case 'transaction.created':
        case 'transaction.pending':
        case 'transaction.completed':
        case 'transaction.failed':
        case 'payment.received':
        case 'payment.sent':
        case 'goal.updated':
        case 'session.revoked':
        case 'account.security.changed':
          void get().refreshFinancialState();
          break;
      }
    },
  }));
}

export const useServerStore = createServerStore();
