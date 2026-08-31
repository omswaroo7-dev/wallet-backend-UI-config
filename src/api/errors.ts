export type WalletApiErrorCode =
  | 'NETWORK_UNAVAILABLE'
  | 'BACKEND_NOT_CONFIGURED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'VALIDATION_ERROR'
  | 'CONFLICT'
  | 'SERVER_ERROR'
  | 'INVALID_RESPONSE'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'DEMO_OPERATION_BLOCKED'
  | 'UNKNOWN';

export class WalletApiError extends Error {
  readonly code: WalletApiErrorCode;
  readonly status?: number;
  readonly requestId?: string;
  readonly details?: unknown;

  constructor(code: WalletApiErrorCode, message: string, options: { status?: number; requestId?: string; details?: unknown; cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.name = 'WalletApiError';
    this.code = code;
    this.status = options.status;
    this.requestId = options.requestId;
    this.details = options.details;
  }
}

export function isWalletApiError(error: unknown): error is WalletApiError {
  return error instanceof WalletApiError;
}

export function publicErrorMessage(error: unknown): string {
  if (!isWalletApiError(error)) return 'WALLET could not complete this request.';
  switch (error.code) {
    case 'BACKEND_NOT_CONFIGURED': return 'WALLET servers are unavailable.';
    case 'NETWORK_UNAVAILABLE': return 'WALLET cannot reach its servers right now.';
    case 'UNAUTHORIZED': return 'Authentication is required to continue.';
    case 'FORBIDDEN': return 'This account is not permitted to perform that action.';
    case 'RATE_LIMITED': return 'Too many requests. Please wait and try again.';
    case 'VALIDATION_ERROR': return 'Some information needs to be corrected before continuing.';
    case 'CONFLICT': return 'The request conflicts with the current account state.';
    case 'TIMEOUT': return 'The WALLET service took too long to respond.';
    case 'DEMO_OPERATION_BLOCKED': return 'This action is unavailable in DEMO / UI Preview mode.';
    case 'SERVER_ERROR': return 'The WALLET service is temporarily unavailable.';
    case 'INVALID_RESPONSE': return 'WALLET received data that did not match the expected server contract.';
    case 'CANCELLED': return 'The request was cancelled.';
    default: return 'WALLET could not complete this request.';
  }
}
