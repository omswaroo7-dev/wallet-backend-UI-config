import https from 'node:https';
import type { IncomingHttpHeaders } from 'node:http';
import { resolveSafeResearchUrl, stripUnsafeHtml, type SafeResearchTarget } from './security.ts';
import { classifyMerchant } from './classifier.ts';
import { GUARDIAN_VERSION, type GuardianSource, type MerchantIntelligence } from './types.ts';

const MAX_RESPONSE_BYTES = 512 * 1024;
const REQUEST_TIMEOUT_MS = 7_000;
const MAX_REDIRECTS = 3;
const USER_AGENT = `WALLET-Guardian/${GUARDIAN_VERSION} research-client`;

interface InstantAnswerPayload {
  AbstractText?: string;
  AbstractSource?: string;
  AbstractURL?: string;
  Heading?: string;
  OfficialDomain?: string;
  Results?: Array<{ FirstURL?: string; Text?: string }>;
}

function requestPinned(target: SafeResearchTarget, accept: string): Promise<{ status: number; headers: IncomingHttpHeaders; body: Uint8Array }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []; let bytes = 0;
    const request = https.request(target.url, {
      method: 'GET',
      headers: { accept, 'user-agent': USER_AGENT },
      servername: target.url.hostname,
      lookup: (_hostname, _options, callback) => callback(null, target.address, target.family),
    }, (response) => {
      const declared = Number(response.headers['content-length'] || 0);
      if (declared > MAX_RESPONSE_BYTES) { request.destroy(new Error('Research response is too large.')); return; }
      response.on('data', (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += buffer.byteLength;
        if (bytes > MAX_RESPONSE_BYTES) { request.destroy(new Error('Research response exceeded size limit.')); return; }
        chunks.push(buffer);
      });
      response.on('end', () => resolve({ status: response.statusCode || 0, headers: response.headers, body: Buffer.concat(chunks) }));
    });
    request.setTimeout(REQUEST_TIMEOUT_MS, () => request.destroy(new Error('Research request timed out.')));
    request.on('error', reject);
    request.end();
  });
}

async function fetchBounded(initial: SafeResearchTarget, accept: string): Promise<{ text: string; contentType: string; finalUrl: string }> {
  let current = initial;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const response = await requestPinned(current, accept);
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = String(response.headers.location || '');
      if (!location) throw new Error('Research redirect missing location.');
      if (redirects === MAX_REDIRECTS) throw new Error('Too many research redirects.');
      current = await resolveSafeResearchUrl(new URL(location, current.url).toString());
      continue;
    }
    if (response.status < 200 || response.status >= 300) throw new Error(`Research request failed with HTTP ${response.status}.`);
    return { text: new TextDecoder().decode(response.body), contentType: String(response.headers['content-type'] || ''), finalUrl: current.url.toString() };
  }
  throw new Error('Too many research redirects.');
}

function source(url: string, label: string, kind: GuardianSource['kind']): GuardianSource {
  return { url, label, kind, fetchedAt: new Date().toISOString() };
}

export async function researchMerchant(normalizedMerchant: string): Promise<MerchantIntelligence> {
  const queryTarget = await resolveSafeResearchUrl(`https://api.duckduckgo.com/?q=${encodeURIComponent(normalizedMerchant)}&format=json&no_html=1&skip_disambig=1`);
  const response = await fetchBounded(queryTarget, 'application/json');
  const payload = JSON.parse(response.text) as InstantAnswerPayload;
  const abstract = String(payload.AbstractText || '').trim();
  const heading = String(payload.Heading || normalizedMerchant).trim();
  let website = String(payload.AbstractURL || payload.Results?.[0]?.FirstURL || '').trim();
  const sources: GuardianSource[] = [];
  if (response.finalUrl) sources.push(source(response.finalUrl, 'DuckDuckGo Instant Answer', 'reference'));

  let officialText = '';
  if (website) {
    try {
      const safeWebsite = await resolveSafeResearchUrl(website);
      const page = await fetchBounded(safeWebsite, 'text/html,application/xhtml+xml');
      officialText = stripUnsafeHtml(page.text).slice(0, 40_000);
      website = page.finalUrl;
      sources.unshift(source(page.finalUrl, heading || normalizedMerchant, 'official'));
    } catch {
      website = '';
    }
  }

  const intel = classifyMerchant(normalizedMerchant, `${abstract} ${officialText}`, website || undefined, abstract || undefined, sources.length);
  return {
    ...intel,
    canonicalName: heading || intel.canonicalName,
    sources,
    researchedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  };
}
