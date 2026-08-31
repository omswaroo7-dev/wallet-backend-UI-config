import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { GuardianEngine } from './engine.ts';
import { GUARDIAN_VERSION, type GuardianTransactionInput } from './types.ts';

export interface GuardianServerOptions {
  token: string;
  engine?: GuardianEngine;
  allowedOrigin?: string;
  firstPort?: number;
  portAttempts?: number;
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a); const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function isAllowedOrigin(origin: string | undefined, explicit?: string): boolean {
  if (!origin) return true; // non-browser local clients still require the token
  if (explicit) return origin === explicit;
  try {
    const parsed = new URL(origin);
    return (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') && ['http:', 'https:'].includes(parsed.protocol);
  } catch { return false; }
}

function json(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  response.end(payload);
}

async function readJson(request: IncomingMessage, maxBytes = 1_000_000): Promise<unknown> {
  const chunks: Buffer[] = []; let bytes = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.byteLength;
    if (bytes > maxBytes) throw new Error('Request body too large.');
    chunks.push(buffer);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function asTransaction(value: unknown): GuardianTransactionInput {
  if (!value || typeof value !== 'object') throw new Error('Invalid transaction.');
  const source = value as Record<string, unknown>;
  const required = ['id', 'walletId', 'type', 'status', 'currency', 'createdAt'] as const;
  for (const key of required) if (typeof source[key] !== 'string' || !String(source[key]).trim()) throw new Error(`Transaction ${key} is required.`);
  if (!Number.isSafeInteger(source.amountMinor)) throw new Error('Transaction amountMinor must be a safe integer.');
  if (!/^[A-Z]{3}$/.test(String(source.currency))) throw new Error('Invalid transaction currency.');
  if (!Number.isFinite(Date.parse(String(source.createdAt)))) throw new Error('Invalid transaction createdAt.');
  return {
    id: String(source.id).slice(0, 256), walletId: String(source.walletId).slice(0, 256), type: String(source.type).slice(0, 80), status: String(source.status).slice(0, 80),
    amountMinor: Number(source.amountMinor), currency: String(source.currency), createdAt: String(source.createdAt),
    completedAt: typeof source.completedAt === 'string' ? source.completedAt.slice(0, 80) : undefined,
    description: typeof source.description === 'string' ? source.description.slice(0, 500) : undefined,
    counterpartyDisplayName: typeof source.counterpartyDisplayName === 'string' ? source.counterpartyDisplayName.slice(0, 200) : undefined,
    merchantDescriptor: typeof source.merchantDescriptor === 'string' ? source.merchantDescriptor.slice(0, 300) : undefined,
    category: typeof source.category === 'string' ? source.category.slice(0, 120) : undefined,
    reference: typeof source.reference === 'string' ? source.reference.slice(0, 256) : undefined,
  };
}

export async function startGuardianServer(options: GuardianServerOptions): Promise<{ server: http.Server; port: number; engine: GuardianEngine }> {
  if (!options.token || options.token.length < 32) throw new Error('Guardian requires a strong per-run local client token.');
  const engine = options.engine || new GuardianEngine();
  const server = http.createServer(async (request, response) => {
    const origin = request.headers.origin;
    if (!isAllowedOrigin(origin, options.allowedOrigin)) return json(response, 403, { error: 'origin_not_allowed' });
    if (origin) {
      response.setHeader('access-control-allow-origin', origin);
      response.setHeader('vary', 'Origin');
      response.setHeader('access-control-allow-headers', 'content-type,x-wallet-guardian-token');
      response.setHeader('access-control-allow-methods', 'GET,POST,DELETE,OPTIONS');
    }
    if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }
    const supplied = String(request.headers['x-wallet-guardian-token'] || '');
    if (!safeEqual(supplied, options.token)) return json(response, 403, { error: 'guardian_authorization_required' });

    try {
      const url = new URL(request.url || '/', 'http://127.0.0.1');
      if (request.method === 'GET' && url.pathname === '/health') return json(response, 200, { status: 'ready', version: GUARDIAN_VERSION, authority: 'intelligence_only', bind: '127.0.0.1' });
      if (request.method === 'POST' && url.pathname === '/v1/transactions/ingest') {
        const body = await readJson(request) as { transactions?: unknown[]; allowResearch?: boolean };
        if (!Array.isArray(body.transactions) || body.transactions.length > 1000) return json(response, 400, { error: 'transactions_array_required' });
        const transactions = body.transactions.map(asTransaction);
        const walletIds = new Set(transactions.map((tx) => tx.walletId));
        if (walletIds.size > 1) return json(response, 400, { error: 'cross_wallet_batch_rejected' });
        const intelligence = await engine.ingestMany(transactions, body.allowResearch !== false);
        return json(response, 200, { analyzed: intelligence.length, intelligence });
      }
      if (request.method === 'GET' && url.pathname === '/v1/monitor') {
        const walletId = url.searchParams.get('walletId') || '';
        if (!walletId) return json(response, 400, { error: 'walletId_required' });
        return json(response, 200, engine.monitor(walletId));
      }
      if (request.method === 'GET' && url.pathname === '/v1/timeline') {
        const walletId = url.searchParams.get('walletId') || '';
        if (!walletId) return json(response, 400, { error: 'walletId_required' });
        return json(response, 200, engine.timeline(walletId, Number(url.searchParams.get('limit') || 30)));
      }
      if (request.method === 'GET' && url.pathname === '/v1/money-map') {
        const walletId = url.searchParams.get('walletId') || '';
        if (!walletId) return json(response, 400, { error: 'walletId_required' });
        return json(response, 200, engine.moneyMap(walletId));
      }
      if (request.method === 'DELETE' && url.pathname === '/v1/privacy/wallet-intelligence') {
        const walletId = url.searchParams.get('walletId') || '';
        if (!walletId) return json(response, 400, { error: 'walletId_required' });
        engine.clearLocalIntelligence(walletId.slice(0, 256));
        return json(response, 200, { cleared: true });
      }
      const intelligenceMatch = request.method === 'GET' && url.pathname.match(/^\/v1\/transactions\/([^/]+)\/intelligence$/);
      if (intelligenceMatch) {
        const walletId = url.searchParams.get('walletId') || '';
        if (!walletId) return json(response, 400, { error: 'walletId_required' });
        return json(response, 200, engine.intelligenceFor(walletId.slice(0, 256), decodeURIComponent(intelligenceMatch[1])) || { unavailable: true });
      }
      if (request.method === 'POST' && url.pathname === '/v1/ai/query') {
        const body = await readJson(request) as { walletId?: unknown; prompt?: unknown };
        if (typeof body.walletId !== 'string' || typeof body.prompt !== 'string' || !body.walletId || !body.prompt.trim() || body.prompt.length > 2000) return json(response, 400, { error: 'walletId_and_prompt_required' });
        return json(response, 200, engine.query(body.walletId.slice(0, 256), body.prompt.trim()));
      }
      return json(response, 404, { error: 'not_found' });
    } catch (error) {
      return json(response, 400, { error: 'guardian_request_failed', message: error instanceof Error ? error.message : 'Invalid request' });
    }
  });

  const firstPort = Math.max(1024, Math.min(65535, options.firstPort || 47831));
  const attempts = Math.max(1, Math.min(50, options.portAttempts || 20));
  let lastError: unknown;
  for (let offset = 0; offset < attempts; offset += 1) {
    const port = firstPort + offset;
    if (port > 65535) break;
    try {
      await new Promise<void>((resolve, reject) => {
        const onError = (error: NodeJS.ErrnoException) => { server.off('listening', onListening); reject(error); };
        const onListening = () => { server.off('error', onError); resolve(); };
        server.once('error', onError); server.once('listening', onListening); server.listen(port, '127.0.0.1');
      });
      return { server, port, engine };
    } catch (error) {
      lastError = error;
      if ((error as NodeJS.ErrnoException)?.code !== 'EADDRINUSE') throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Guardian could not bind a loopback port.');
}
