import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTS = new Set(['localhost', 'localhost.localdomain', 'metadata.google.internal']);

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = parts;
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

function mappedIpv4(ip: string): string | null {
  const value = ip.toLowerCase();
  const dotted = value.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) return dotted[1];
  const hex = value.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (!hex) return null;
  const high = Number.parseInt(hex[1], 16); const low = Number.parseInt(hex[2], 16);
  return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
}

function isPrivateIpv6(ip: string): boolean {
  const value = ip.toLowerCase();
  const mapped = mappedIpv4(value);
  if (mapped) return isPrivateIpv4(mapped);
  return value === '::1' || value === '::' || value.startsWith('fc') || value.startsWith('fd') || value.startsWith('fe8') || value.startsWith('fe9') || value.startsWith('fea') || value.startsWith('feb') || value.startsWith('ff');
}

export function isBlockedIp(ip: string): boolean {
  const kind = net.isIP(ip);
  if (kind === 4) return isPrivateIpv4(ip);
  if (kind === 6) return isPrivateIpv6(ip);
  return true;
}

export interface SafeResearchTarget {
  url: URL;
  address: string;
  family: 4 | 6;
}

export async function resolveSafeResearchUrl(raw: string): Promise<SafeResearchTarget> {
  const url = new URL(raw);
  if (url.protocol !== 'https:') throw new Error('Guardian research only allows HTTPS URLs.');
  if (url.username || url.password) throw new Error('Research URLs cannot contain credentials.');
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname || BLOCKED_HOSTS.has(hostname) || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal')) throw new Error('Private or local research host blocked.');
  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) throw new Error('Private-network IP blocked.');
    url.hash = '';
    return { url, address: hostname, family: net.isIP(hostname) as 4 | 6 };
  }
  const answers = await dns.lookup(hostname, { all: true, verbatim: true });
  if (!answers.length || answers.some(({ address }) => isBlockedIp(address))) throw new Error('Research DNS resolved to a blocked network.');
  const selected = answers[0];
  url.hash = '';
  return { url, address: selected.address, family: selected.family as 4 | 6 };
}

export async function assertSafeResearchUrl(raw: string): Promise<URL> {
  return (await resolveSafeResearchUrl(raw)).url;
}

export function stripUnsafeHtml(html: string): string {
  return String(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100_000);
}
