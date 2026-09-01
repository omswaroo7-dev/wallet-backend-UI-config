function validateLoopback(raw: string | undefined): { baseUrl: string; issue?: string } {
  const value = String(raw ?? '').trim().replace(/\/+$/, '');
  if (!value) return { baseUrl: '' };
  try {
    const parsed = new URL(value);
    const loopback = ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(parsed.hostname);
    if (!loopback) return { baseUrl: '', issue: 'Guardian must use a loopback host.' };
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { baseUrl: '', issue: 'Guardian must use HTTP/HTTPS on loopback.' };
    if (parsed.username || parsed.password) return { baseUrl: '', issue: 'Guardian URL cannot contain credentials.' };
    parsed.pathname = parsed.pathname.replace(/\/+$/, ''); parsed.search = ''; parsed.hash = '';
    return { baseUrl: parsed.toString().replace(/\/+$/, '') };
  } catch { return { baseUrl: '', issue: 'Guardian URL is invalid.' }; }
}

const endpoint = validateLoopback(import.meta.env.VITE_GUARDIAN_BASE_URL);
const token = String(import.meta.env.VITE_GUARDIAN_TOKEN ?? '').trim();

export const guardianRuntime = Object.freeze({
  baseUrl: endpoint.baseUrl,
  token: token.length >= 32 ? token : '',
  configured: Boolean(endpoint.baseUrl && token.length >= 32),
  issue: endpoint.issue || (endpoint.baseUrl && token.length < 32 ? 'Guardian local client token is missing.' : ''),
});
