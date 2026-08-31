export type AuthorizationResult = 'authorization_success' | 'authorization_failed';

export interface TrustedAuthorizationRequest {
  actionId: string;
  purpose: 'payment' | 'withdrawal' | 'investment' | 'sensitive_setting' | 'payment_method_removal';
  secret: string;
}

export interface TrustedAuthorizationAdapter {
  verify(request: TrustedAuthorizationRequest): Promise<boolean>;
}

/**
 * Secret handling boundary. The caller owns the ephemeral input and must clear it immediately.
 * Only the boolean-derived result leaves this function; the secret is never returned or logged.
 */
export async function authorizeWithTrustedService(adapter: TrustedAuthorizationAdapter, request: TrustedAuthorizationRequest): Promise<AuthorizationResult> {
  const ok = await adapter.verify(request);
  return ok ? 'authorization_success' : 'authorization_failed';
}
