function cleanUrl(value: string | undefined): string {
  return String(value ?? '').trim().replace(/\/+$/, '');
}

function isLoopbackHost(hostname: string): boolean {
  return ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(hostname);
}

interface EndpointValidation {
  value: string;
  issue?: string;
}

function validatePublicEndpoint(rawUrl: string, label: string, allowedSecureProtocol: 'https:' | 'wss:'): EndpointValidation {
  if (!rawUrl) return { value: '' };
  try {
    const parsed = new URL(rawUrl);
    if (parsed.username || parsed.password) return { value: '', issue: `${label} must not contain embedded credentials.` };
    const secure = parsed.protocol === allowedSecureProtocol;
    const localProtocol = allowedSecureProtocol === 'https:' ? parsed.protocol === 'http:' : parsed.protocol === 'ws:';
    const local = localProtocol && isLoopbackHost(parsed.hostname);
    if (import.meta.env.PROD && !secure) return { value: '', issue: `${label} must use HTTPS/WSS in production builds.` };
    if (!secure && !(import.meta.env.DEV && local)) return { value: '', issue: `${label} must use HTTPS/WSS outside local development.` };
    return { value: rawUrl };
  } catch {
    return { value: '', issue: `${label} is not a valid URL.` };
  }
}

const apiEndpoint = validatePublicEndpoint(cleanUrl(import.meta.env.VITE_WALLET_API_BASE_URL), 'VITE_WALLET_API_BASE_URL', 'https:');
const realtimeEndpoint = validatePublicEndpoint(cleanUrl(import.meta.env.VITE_WALLET_REALTIME_URL), 'VITE_WALLET_REALTIME_URL', 'wss:');
const demoMode = import.meta.env.DEV && String(import.meta.env.VITE_WALLET_DEMO_MODE ?? '').toLowerCase() === 'true';
const configurationIssues = [apiEndpoint.issue, realtimeEndpoint.issue].filter((issue): issue is string => Boolean(issue));

export const runtimeConfig = Object.freeze({
  apiBaseUrl: apiEndpoint.value,
  realtimeUrl: realtimeEndpoint.value,
  demoMode,
  backendConfigured: Boolean(apiEndpoint.value),
  realtimeConfigured: Boolean(realtimeEndpoint.value),
  configurationIssues: Object.freeze(configurationIssues),
  environment: import.meta.env.PROD ? 'production' : 'development',
});

export type RuntimeConfig = typeof runtimeConfig;
