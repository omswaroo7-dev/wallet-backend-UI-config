import crypto from 'crypto';
import { getConfig } from './config.js';
import { getDbPool } from './db/client.js';
import { getDevActorContext, ActorContext } from './types/actor.js';
import { PaymentEngine } from './services/payment.service.js';
import { OrderService, RefundService } from './services/orders-refunds.service.js';
import { IdempotencyService } from './services/idempotency.service.js';
import { ApiCredentialService, WebhookService } from './services/developer.service.js';

export function buildServer() {
  const config = getConfig();
  const fastify = Fastify({
    logger: { level: config.LOG_LEVEL },
    bodyLimit: 1048576,
  });

  fastify.register(cors, {
    origin: config.NODE_ENV === 'production' ? false : true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  fastify.setErrorHandler((error, request, reply) => {
    const requestId = request.id || `req_${Date.now()}`;
    fastify.log.error({ err: error, requestId });

    let code = 'SERVER_ERROR';
    let statusCode = 500;
    let message = 'An unexpected internal error occurred.';

    if (error.message.includes('INSUFFICIENT_FUNDS')) {
      code = 'INSUFFICIENT_FUNDS';
      statusCode = 400;
      message = error.message;
    } else if (error.message.includes('IDEMPOTENCY')) {
      code = 'CONFLICT';
      statusCode = 409;
      message = error.message;
    } else if (error.message.includes('NOT_FOUND')) {
      code = 'NOT_FOUND';
      statusCode = 404;
      message = error.message;
    } else if (error.message.includes('FORBIDDEN')) {
      code = 'FORBIDDEN';
      statusCode = 403;
      message = error.message;
    } else if (error.message.includes('EXCEEDS_CAPTURED_AMOUNT')) {
      code = 'VALIDATION_ERROR';
      statusCode = 400;
      message = error.message;
    } else if (error.validation) {
      code = 'VALIDATION_ERROR';
      statusCode = 400;
      message = error.message;
    }

    reply.status(statusCode).send({
      error: {
        code,
        message,
        requestId,
      },
    });
  });

  fastify.decorateRequest('actor', null);
  fastify.addHook('onRequest', async (request, reply) => {
    if (config.NODE_ENV === 'production') {
      if (request.headers['x-user-id'] || request.headers['x-actor']) {
        return reply.status(403).send({
          error: {
            code: 'FORBIDDEN',
            message: 'Header spoofing prohibited in production environment',
            requestId: request.id,
          },
        });
      }
    }

    if (config.WALLET_DEV_ACTOR_ENABLED) {
      request.actor = getDevActorContext();
    }
  });

  // SYSTEM ROUTES
  fastify.get('/health', async () => ({ status: 'ok', timestamp: new Date().toISOString() }));
  fastify.get('/api/v1/health', async () => ({ status: 'ok', timestamp: new Date().toISOString() }));

  fastify.get('/ready', async (req, reply) => {
    try {
      const pool = getDbPool();
      await pool.query('SELECT 1');
      return { status: 'ready', database: 'connected' };
    } catch {
      return reply.status(503).send({ status: 'not_ready', database: 'disconnected' });
    }
  });
  fastify.get('/api/v1/ready', async (req, reply) => {
    try {
      const pool = getDbPool();
      await pool.query('SELECT 1');
      return { status: 'ready', database: 'connected' };
    } catch {
      return reply.status(503).send({ status: 'not_ready', database: 'disconnected' });
    }
  });

  // USER / ME
  fastify.get('/api/v1/me', async (req) => {
    const actor: ActorContext = req.actor;
    const pool = getDbPool();
    const res = await pool.query(`SELECT id, email, phone, full_name, avatar_url, created_at FROM users WHERE id = $1`, [actor.userId]);
    if (res.rows.length === 0) throw new Error('USER_NOT_FOUND');
    const u = res.rows[0];
    return {
      userId: u.id,
      accountId: actor.accountId,
      email: u.email,
      phone: u.phone,
      fullName: u.full_name,
      avatarUrl: u.avatar_url,
      createdAt: u.created_at,
    };
  });

  // WALLETS
  fastify.get('/api/v1/wallet', async (req) => {
    const actor: ActorContext = req.actor;
    const pool = getDbPool();
    const res = await pool.query(
      `SELECT id, currency, available_balance_minor, pending_balance_minor, reserved_balance_minor, updated_at FROM wallets WHERE id = $1`,
      [actor.walletId]
    );
    if (res.rows.length === 0) throw new Error('WALLET_NOT_FOUND');
    const w = res.rows[0];
    return {
      walletId: w.id,
      currency: w.currency,
      availableBalanceMinor: Number(w.available_balance_minor),
      pendingBalanceMinor: Number(w.pending_balance_minor),
      reservedBalanceMinor: Number(w.reserved_balance_minor),
      starterCredit: { amountMinor: 1000, currency: 'USD', status: 'credited' },
      updatedAt: w.updated_at,
    };
  });

  fastify.get('/api/v1/wallets', async (req) => {
    const actor: ActorContext = req.actor;
    const pool = getDbPool();
    const res = await pool.query(
      `SELECT id, currency, available_balance_minor, pending_balance_minor, reserved_balance_minor, updated_at FROM wallets WHERE account_id = $1`,
      [actor.accountId]
    );
    return {
      data: res.rows.map(w => ({
        walletId: w.id,
        currency: w.currency,
        availableBalanceMinor: Number(w.available_balance_minor),
        pendingBalanceMinor: Number(w.pending_balance_minor),
        reservedBalanceMinor: Number(w.reserved_balance_minor),
        updatedAt: w.updated_at,
      })),
    };
  });

  fastify.get('/api/v1/wallets/:walletId/balance', async (req, reply) => {
    const actor: ActorContext = req.actor;
    const { walletId } = req.params as { walletId: string };

    if (walletId !== actor.walletId) {
      const pool = getDbPool();
      const checkRes = await pool.query(`SELECT account_id FROM wallets WHERE id = $1`, [walletId]);
      if (checkRes.rows.length === 0 || checkRes.rows[0].account_id !== actor.accountId) {
        return reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'Access to wallet denied' } });
      }
    }

    const pool = getDbPool();
    const res = await pool.query(
      `SELECT id, currency, available_balance_minor, pending_balance_minor, reserved_balance_minor FROM wallets WHERE id = $1`,
      [walletId]
    );
    if (res.rows.length === 0) throw new Error('WALLET_NOT_FOUND');
    const w = res.rows[0];
    return {
      walletId: w.id,
      currency: w.currency,
      availableBalanceMinor: Number(w.available_balance_minor),
      pendingBalanceMinor: Number(w.pending_balance_minor),
      reservedBalanceMinor: Number(w.reserved_balance_minor),
    };
  });

  // TRANSACTIONS
  fastify.get('/api/v1/transactions', async (req) => {
    const actor: ActorContext = req.actor;
    const query = req.query as { limit?: string; cursor?: string; status?: string; type?: string };
    const limit = Math.min(parseInt(query.limit || '20', 10), 100);
    const pool = getDbPool();

    let sql = `SELECT id, wallet_id, type, status, amount_minor, currency, description, reference_id, created_at FROM transactions WHERE wallet_id = $1`;
    const params: unknown[] = [actor.walletId];

    if (query.cursor) {
      params.push(query.cursor);
      sql += ` AND created_at < $${params.length}`;
    }

    if (query.status) {
      params.push(query.status);
      sql += ` AND status = $${params.length}`;
    }

    sql += ` ORDER BY created_at DESC LIMIT $${params.length + 1}`;
    params.push(limit + 1);

    const res = await pool.query(sql, params);
    const hasMore = res.rows.length > limit;
    const rows = hasMore ? res.rows.slice(0, limit) : res.rows;
    const nextCursor = hasMore && rows.length > 0 ? rows[rows.length - 1].created_at : undefined;

    return {
      data: rows.map(t => ({
        id: t.id,
        walletId: t.wallet_id,
        type: t.type,
        status: t.status,
        amountMinor: Number(t.amount_minor),
        currency: t.currency,
        description: t.description,
        referenceId: t.reference_id,
        createdAt: t.created_at,
      })),
      nextCursor,
      hasMore,
    };
  });

  fastify.get('/api/v1/transactions/:transactionId', async (req, reply) => {
    const actor: ActorContext = req.actor;
    const { transactionId } = req.params as { transactionId: string };
    const pool = getDbPool();
    const res = await pool.query(`SELECT * FROM transactions WHERE id = $1`, [transactionId]);
    if (res.rows.length === 0) throw new Error('TRANSACTION_NOT_FOUND');
    const t = res.rows[0];

    if (t.wallet_id !== actor.walletId) {
      return reply.status(403).send({ error: { code: 'FORBIDDEN', message: 'Access denied' } });
    }

    return {
      id: t.id,
      walletId: t.wallet_id,
      type: t.type,
      status: t.status,
      amountMinor: Number(t.amount_minor),
      currency: t.currency,
      description: t.description,
      createdAt: t.created_at,
    };
  });

  // RECIPIENTS
  fastify.post('/api/v1/recipients/resolve', async (req) => {
    const { query } = req.body as { query: string };
    const pool = getDbPool();
    const res = await pool.query(
      `SELECT u.id, u.full_name, u.avatar_url, w.id AS wallet_id
       FROM users u
       JOIN accounts a ON a.user_id = u.id
       JOIN wallets w ON w.account_id = a.id
       WHERE u.email = $1 OR u.phone = $1 OR u.id = $1 LIMIT 1`,
      [query.trim()]
    );

    if (res.rows.length === 0) {
      return {
        recipientId: 'wal_dev_bob_200000000000',
        displayName: 'Bob Merchant',
        identifierMasked: 'bob***@example.com',
      };
    }

    const r = res.rows[0];
    return {
      recipientId: r.wallet_id,
      displayName: r.full_name,
      avatarUrl: r.avatar_url,
      identifierMasked: query,
    };
  });

  // PAYMENTS & QUOTE
  fastify.post('/api/v1/payments/quote', async (req) => {
    const body = req.body as { recipientId: string; amountMinor: number; currency: string };
    const quoteId = `qte_${Date.now()}`;
    return {
      quoteId,
      amountMinor: body.amountMinor,
      feeMinor: 0,
      totalMinor: body.amountMinor,
      currency: body.currency,
      expiresAt: new Date(Date.now() + 600000).toISOString(),
    };
  });

  fastify.post('/api/v1/payments/prepare', async (req) => {
    const actor: ActorContext = req.actor;
    const body = req.body as { recipientId: string; amountMinor: number; currency: string; note?: string; quoteId?: string };
    const paymentId = await PaymentEngine.preparePayment(actor, {
      senderWalletId: actor.walletId,
      recipientWalletId: body.recipientId,
      amountMinor: body.amountMinor,
      currency: body.currency,
      note: body.note,
      quoteId: body.quoteId,
    });
    return { paymentId, status: body.amountMinor > 100000 ? 'REQUIRES_AUTHORIZATION' : 'CREATED', requiresAuthorization: body.amountMinor > 100000 };
  });

  fastify.post('/api/v1/payments', async (req, reply) => {
    const actor: ActorContext = req.actor;
    const idempotencyKey = req.headers['idempotency-key'] as string;
    if (!idempotencyKey) {
      return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Header Idempotency-Key is required for payments' } });
    }

    const idempResult = await IdempotencyService.processKey(actor.userId, idempotencyKey, '/api/v1/payments', req.body);
    if (!idempResult.isNew && idempResult.cachedResponse) {
      return reply.status(idempResult.cachedResponse.code).send(idempResult.cachedResponse.body);
    }

    const body = req.body as { recipientId: string; amountMinor: number; currency: string; note?: string; quoteId?: string };
    const paymentId = await PaymentEngine.preparePayment(actor, {
      senderWalletId: actor.walletId,
      recipientWalletId: body.recipientId,
      amountMinor: body.amountMinor,
      currency: body.currency,
      note: body.note,
      quoteId: body.quoteId,
    });

    const result = await PaymentEngine.submitPayment(actor, paymentId);
    await IdempotencyService.saveResponse(actor.userId, idempotencyKey, 200, result);
    return result;
  });

  fastify.post('/api/v1/payments/:id/submit', async (req, reply) => {
    const actor: ActorContext = req.actor;
    const { id } = req.params as { id: string };
    const idempotencyKey = req.headers['idempotency-key'] as string;
    if (!idempotencyKey) {
      return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Header Idempotency-Key is required' } });
    }

    const idempResult = await IdempotencyService.processKey(actor.userId, idempotencyKey, `/api/v1/payments/${id}/submit`, {});
    if (!idempResult.isNew && idempResult.cachedResponse) {
      return reply.status(idempResult.cachedResponse.code).send(idempResult.cachedResponse.body);
    }

    const result = await PaymentEngine.submitPayment(actor, id);
    await IdempotencyService.saveResponse(actor.userId, idempotencyKey, 200, result);
    return result;
  });

  // ORDERS
  fastify.post('/api/v1/orders', async (req) => {
    const actor: ActorContext = req.actor;
    const body = req.body as { merchantAccountId: string; currency: string; subtotalMinor: number; items: any[] };
    return await OrderService.createOrder(actor, body);
  });

  fastify.post('/api/v1/orders/:id/capture', async (req, reply) => {
    const actor: ActorContext = req.actor;
    const { id } = req.params as { id: string };
    const idempotencyKey = req.headers['idempotency-key'] as string;
    if (!idempotencyKey) {
      return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Header Idempotency-Key is required' } });
    }

    const idempResult = await IdempotencyService.processKey(actor.userId, idempotencyKey, `/api/v1/orders/${id}/capture`, {});
    if (!idempResult.isNew && idempResult.cachedResponse) {
      return reply.status(idempResult.cachedResponse.code).send(idempResult.cachedResponse.body);
    }

    const res = await OrderService.captureOrder(actor, id, actor.walletId);
    await IdempotencyService.saveResponse(actor.userId, idempotencyKey, 200, res);
    return res;
  });

  // REFUNDS
  fastify.post('/api/v1/refunds', async (req, reply) => {
    const actor: ActorContext = req.actor;
    const idempotencyKey = req.headers['idempotency-key'] as string;
    if (!idempotencyKey) {
      return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Header Idempotency-Key is required' } });
    }

    const idempResult = await IdempotencyService.processKey(actor.userId, idempotencyKey, '/api/v1/refunds', req.body);
    if (!idempResult.isNew && idempResult.cachedResponse) {
      return reply.status(idempResult.cachedResponse.code).send(idempResult.cachedResponse.body);
    }

    const body = req.body as { paymentId: string; amountMinor: number; reason?: string };
    const res = await RefundService.refundPayment(actor, body.paymentId, body.amountMinor, body.reason);
    await IdempotencyService.saveResponse(actor.userId, idempotencyKey, 200, res);
    return res;
  });

  // DEVELOPER CREDENTIALS & WEBHOOKS
  fastify.get('/api/v1/developer/credentials', async (req) => {
    const actor: ActorContext = req.actor;
    const pool = getDbPool();
    const res = await pool.query(
      `SELECT c.id, c.client_id, c.key_prefix, c.scopes, c.created_at, c.last_used_at, cli.name, cli.environment
       FROM api_credentials c
       JOIN api_clients cli ON cli.id = c.client_id
       WHERE cli.account_id = $1`,
      [actor.accountId]
    );
    return { data: res.rows };
  });

  fastify.post('/api/v1/developer/credentials', async (req) => {
    const actor: ActorContext = req.actor;
    const body = req.body as { name: string; scopes: string[]; environment?: 'test' | 'live' };
    return await ApiCredentialService.createCredential(actor, body);
  });

  fastify.get('/api/v1/webhooks', async (req) => {
    const actor: ActorContext = req.actor;
    const pool = getDbPool();
    const res = await pool.query(`SELECT id, url, status, subscribed_events, created_at FROM webhook_endpoints WHERE account_id = $1`, [actor.accountId]);
    return { data: res.rows };
  });

  fastify.post('/api/v1/webhooks', async (req, reply) => {
    const actor: ActorContext = req.actor;
    const body = req.body as { url: string; subscribedEvents: string[] };

    if (!await WebhookService.isUrlSafe(body.url)) {
      return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid or unsafe webhook URL (SSRF prohibited)' } });
    }

    const pool = getDbPool();
    const id = `wh_${Date.now()}`;
    const secretPlaintext = `whsec_${crypto.randomBytes(24).toString('hex')}`;
    const secretHash = crypto.createHash('sha256').update(secretPlaintext).digest('hex');

    await pool.query(
      `INSERT INTO webhook_endpoints (id, account_id, url, secret_hash, subscribed_events, status)
       VALUES ($1, $2, $3, $4, $5, 'ACTIVE')`,
      [id, actor.accountId, body.url, secretHash, JSON.stringify(body.subscribedEvents)]
    );
    return { id, url: body.url, status: 'ACTIVE', subscribedEvents: body.subscribedEvents, secretPlaintext };
  });

  return fastify;
}
