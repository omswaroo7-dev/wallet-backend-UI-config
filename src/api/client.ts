import { runtimeConfig } from '@/config/runtime';
import { secureSessionStore, type SecureSessionStore } from '@/security/sessionStore';
import { WalletApiError } from '@/api/errors';
import { isUiPreviewActive } from '@/runtime/uiPreview';

export interface ApiRequestOptions<TBody = unknown> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: TBody;
  signal?: AbortSignal;
  timeoutMs?: number;
  idempotencyKey?: string;
  headers?: Record<string, string>;
  retry?: 'none' | 'safe-once';
}

export interface ApiClientOptions {
  baseUrl: string;
  sessionStore: SecureSessionStore;
  fetchImpl?: typeof fetch;
}

function mapHttpError(status: number): WalletApiError['code'] {
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 422 || status === 400) return 'VALIDATION_ERROR';
  if (status === 429) return 'RATE_LIMITED';
  if (status >= 500) return 'SERVER_ERROR';
  return 'UNKNOWN';
}

function mergeSignals(parent: AbortSignal | undefined, timeoutMs: number): { signal: AbortSignal; cleanup: () => void; timedOut: () => boolean } {
  const controller = new AbortController();
  let timeoutTriggered = false;
  const onAbort = () => controller.abort(parent?.reason);
  if (parent?.aborted) controller.abort(parent.reason);
  else parent?.addEventListener('abort', onAbort, { once: true });
  const timer = globalThis.setTimeout(() => {
    timeoutTriggered = true;
    controller.abort(new DOMException('Request timed out', 'TimeoutError'));
  }, timeoutMs);
  return {
    signal: controller.signal,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      parent?.removeEventListener('abort', onAbort);
    },
    timedOut: () => timeoutTriggered,
  };
}

async function probeApiEndpoint(baseUrl: string, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<void> {
  if (!baseUrl) throw new WalletApiError('BACKEND_NOT_CONFIGURED', 'WALLET server endpoint is not configured.');
  const requestId = crypto.randomUUID();
  const combined = mergeSignals(signal, 6_000);
  try {
    const response = await fetchImpl(`${baseUrl}/v1/me`, {
      method: 'GET',
      headers: { Accept: 'application/json', 'X-Request-ID': requestId },
      signal: combined.signal,
      cache: 'no-store',
      credentials: 'omit',
    });
    if (response.status >= 500) {
      throw new WalletApiError('SERVER_ERROR', 'The WALLET service is temporarily unavailable.', { status: response.status, requestId: response.headers.get('x-request-id') || requestId });
    }
  } catch (error) {
    if (error instanceof WalletApiError) throw error;
    if (signal?.aborted) throw new WalletApiError('CANCELLED', 'The request was cancelled.', { requestId, cause: error });
    if (combined.timedOut()) throw new WalletApiError('TIMEOUT', 'The WALLET service took too long to respond.', { requestId, cause: error });
    throw new WalletApiError('NETWORK_UNAVAILABLE', 'The WALLET service could not be reached.', { requestId, cause: error });
  } finally {
    combined.cleanup();
  }
}

export class ApiClient {
  private readonly baseUrl: string;
  private readonly sessionStore: SecureSessionStore;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.sessionStore = options.sessionStore;
    this.fetchImpl = options.fetchImpl ?? fetch.bind(globalThis);
  }

  get configured(): boolean {
    return Boolean(this.baseUrl);
  }

  async probe(signal?: AbortSignal): Promise<void> {
    await probeApiEndpoint(this.baseUrl, this.fetchImpl, signal);
  }

  async request<TResponse, TBody = unknown>(path: string, options: ApiRequestOptions<TBody> = {}): Promise<TResponse> {
    if (isUiPreviewActive()) throw new WalletApiError('DEMO_OPERATION_BLOCKED', 'Server requests are disabled in UI Preview mode.');
    if (!this.baseUrl) throw new WalletApiError('BACKEND_NOT_CONFIGURED', 'WALLET API base URL is not configured.');
    const method = options.method ?? 'GET';
    if (!path || /^https?:\/\//i.test(path)) {
      throw new WalletApiError('VALIDATION_ERROR', 'API requests must use a relative WALLET endpoint path.');
    }
    const retryAllowed = options.retry === 'safe-once' && method === 'GET';
    const requestId = crypto.randomUUID();
    const session = await this.sessionStore.getSession();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Request-ID': requestId,
      ...options.headers,
    };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (session?.accessToken) headers.Authorization = `Bearer ${session.accessToken}`;
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

    const execute = async (): Promise<TResponse> => {
      const combined = mergeSignals(options.signal, options.timeoutMs ?? 12_000);
      try {
        const response = await this.fetchImpl(`${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`, {
          method,
          headers,
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
          signal: combined.signal,
          cache: 'no-store',
          credentials: 'omit',
        });
        const responseRequestId = response.headers.get('x-request-id') || requestId;
        let payload: unknown = null;
        const text = await response.text();
        if (text) {
          try { payload = JSON.parse(text); }
          catch { payload = { message: 'The server returned a non-JSON response.' }; }
        }
        if (!response.ok) {
          if (response.status === 401) await this.sessionStore.clearSession();
          const message = typeof payload === 'object' && payload && 'message' in payload && typeof (payload as { message?: unknown }).message === 'string'
            ? String((payload as { message: string }).message)
            : `WALLET API request failed with status ${response.status}.`;
          throw new WalletApiError(mapHttpError(response.status), message, { status: response.status, requestId: responseRequestId });
        }
        return payload as TResponse;
      } catch (error) {
        if (error instanceof WalletApiError) throw error;
        if (options.signal?.aborted) throw new WalletApiError('CANCELLED', 'The request was cancelled.', { requestId, cause: error });
        if (combined.timedOut()) throw new WalletApiError('TIMEOUT', 'The request timed out.', { requestId, cause: error });
        throw new WalletApiError('NETWORK_UNAVAILABLE', 'The WALLET backend could not be reached.', { requestId, cause: error });
      } finally {
        combined.cleanup();
      }
    };

    try {
      return await execute();
    } catch (error) {
      if (!retryAllowed || !(error instanceof WalletApiError) || !['NETWORK_UNAVAILABLE', 'SERVER_ERROR', 'TIMEOUT'].includes(error.code)) throw error;
      return execute();
    }
  }
}

export const apiClient = new ApiClient({ baseUrl: runtimeConfig.apiBaseUrl, sessionStore: secureSessionStore });

export async function probeWalletServer(signal?: AbortSignal): Promise<void> {
  await probeApiEndpoint(runtimeConfig.apiBaseUrl.replace(/\/+$/, ''), fetch.bind(globalThis), signal);
}
