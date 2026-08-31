import crypto from 'crypto';
import net from 'net';
import dns from 'dns/promises';
import http from 'http';
import https from 'https';
import { getDbPool } from '../db/client.js';
import { ActorContext } from '../types/actor.js';

export interface CreateApiCredentialParams {
  name: string;
  scopes: string[];
  environment?: 'test' | 'live';
}

export class ApiCredentialService {
  static async createCredential(actor: ActorContext, params: CreateApiCredentialParams) {
    const pool = getDbPool();
    const env = params.environment || 'test';
    const prefix = env === 'live' ? 'wallet_live_' : 'wallet_test_';

    const secretRandom = crypto.randomBytes(32).toString('hex');
    const fullSecret = `${prefix}sk_${secretRandom}`;

    const secretHash = crypto.createHash('sha256').update(fullSecret).digest('hex');
    const clientId = `api_${crypto.randomUUID()}`;
    const credId = `cred_${crypto.randomUUID()}`;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      await client.query(
        `INSERT INTO api_clients (id, account_id, name, environment) VALUES ($1, $2, $3, $4)`,
        [clientId, actor.accountId, params.name, env]
      );

      await client.query(
        `INSERT INTO api_credentials (id, client_id, key_prefix, secret_hash, scopes)
         VALUES ($1, $2, $3, $4, $5)`,
        [credId, clientId, prefix, secretHash, JSON.stringify(params.scopes)]
      );

      await client.query('COMMIT');
      return {
        credentialId: credId,
        clientId,
        name: params.name,
        environment: env,
        scopes: params.scopes,
        secretPlaintext: fullSecret,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  static async verifySecret(fullSecret: string): Promise<{ clientId: string; accountId: string; scopes: string[] } | null> {
    const pool = getDbPool();
    const hash = crypto.createHash('sha256').update(fullSecret).digest('hex');

    const res = await pool.query(
      `SELECT c.id AS credential_id, c.client_id, c.scopes, c.revoked_at, c.expires_at, cli.account_id
       FROM api_credentials c
       JOIN api_clients cli ON cli.id = c.client_id
       WHERE c.secret_hash = $1`,
      [hash]
    );

    if (res.rows.length === 0) return null;
    const cred = res.rows[0];

    if (cred.revoked_at || (cred.expires_at && new Date(cred.expires_at) < new Date())) {
      return null;
    }

    await pool.query(`UPDATE api_credentials SET last_used_at = NOW() WHERE id = $1`, [cred.credential_id]);

    return {
      clientId: cred.client_id,
      accountId: cred.account_id,
      scopes: cred.scopes as string[],
    };
  }
}

export class WebhookService {
  static isIpPrivate(ip: string): boolean {
    if (!net.isIP(ip)) return true;

    // IPv4 private/loopback/link-local ranges
    if (net.isIPv4(ip)) {
      if (ip.startsWith('127.') || ip.startsWith('10.') || ip.startsWith('169.254.') || ip.startsWith('192.168.')) {
        return true;
      }
      if (ip.startsWith('172.')) {
        const second = parseInt(ip.split('.')[1], 10);
        if (second >= 16 && second <= 31) return true;
      }
      if (ip === '0.0.0.0') return true;
    }

    // IPv6 private/loopback
    if (net.isIPv6(ip)) {
      const normalized = ip.toLowerCase();
      if (normalized === '::1' || normalized === '::' || normalized.startsWith('fe80:') || normalized.startsWith('fd')) {
        return true;
      }
    }

    return false;
  }

  /**
   * SSRF Protection check with DNS resolution for hostname.
   */
  static async isUrlSafe(targetUrl: string): Promise<boolean> {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;

      const hostname = parsed.hostname;
      if (hostname === 'localhost') return false;

      if (net.isIP(hostname)) {
        return !WebhookService.isIpPrivate(hostname);
      }

      // Resolve DNS to verify IP addresses
      const addresses = await dns.resolve(hostname);
      for (const ip of addresses) {
        if (WebhookService.isIpPrivate(ip)) {
          return false;
        }
      }

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Signs a webhook payload using HMAC-SHA256.
   */
  static signPayload(payload: string, secret: string, timestamp: number): string {
    const dataToSign = `${timestamp}.${payload}`;
    return crypto.createHmac('sha256', secret).update(dataToSign).digest('hex');
  }

  /**
   * Dispatches webhooks for an outbox event.
   */
  static async queueDeliveriesForEvent(eventType: string, payload: unknown) {
    const pool = getDbPool();
    const endpointsRes = await pool.query(
      `SELECT id, secret_hash FROM webhook_endpoints WHERE status = 'ACTIVE' AND subscribed_events @> $1::jsonb`,
      [JSON.stringify([eventType])]
    );

    for (const ep of endpointsRes.rows) {
      const deliveryId = `whd_${crypto.randomUUID()}`;
      await pool.query(
        `INSERT INTO webhook_deliveries (id, endpoint_id, event_type, payload, status)
         VALUES ($1, $2, $3, $4, 'PENDING')`,
        [deliveryId, ep.id, eventType, JSON.stringify(payload)]
      );
    }
  }

  /**
   * Delivers pending webhook calls.
   */
  static async deliverPendingWebhooks(batchSize = 10): Promise<number> {
    const pool = getDbPool();
    const client = await pool.connect();
    let deliveredCount = 0;

    try {
      await client.query('BEGIN');

      const selectRes = await client.query(
        `SELECT d.id AS delivery_id, d.event_type, d.payload, d.attempt_count, e.url, e.secret_hash
         FROM webhook_deliveries d
         JOIN webhook_endpoints e ON e.id = d.endpoint_id
         WHERE d.status = 'PENDING' AND (d.next_retry_at IS NULL OR d.next_retry_at <= NOW())
         LIMIT $1
         FOR UPDATE OF d SKIP LOCKED`,
        [batchSize]
      );

      for (const row of selectRes.rows) {
        const payloadStr = JSON.stringify(row.payload);
        const timestamp = Math.floor(Date.now() / 1000);
        const signature = WebhookService.signPayload(payloadStr, row.secret_hash, timestamp);

        let success = false;
        let responseStatus = 0;

        try {
          if (await WebhookService.isUrlSafe(row.url)) {
            // Attempt HTTP POST request
            const reqPromise = new Promise<{ statusCode: number }>((resolve, reject) => {
              const u = new URL(row.url);
              const lib = u.protocol === 'https:' ? https : http;
              const req = lib.request(u, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Wallet-Signature': signature,
                  'X-Wallet-Timestamp': timestamp.toString(),
                },
                timeout: 3000,
              }, (res) => {
                resolve({ statusCode: res.statusCode || 500 });
              });
              req.on('error', reject);
              req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
              req.write(payloadStr);
              req.end();
            });

            const res = await reqPromise;
            responseStatus = res.statusCode;
            if (res.statusCode >= 200 && res.statusCode < 300) {
              success = true;
            }
          }
        } catch {
          success = false;
        }

        const newAttempt = row.attempt_count + 1;
        if (success) {
          await client.query(
            `UPDATE webhook_deliveries SET status = 'DELIVERED', attempt_count = $1, response_status = $2 WHERE id = $3`,
            [newAttempt, responseStatus, row.delivery_id]
          );
          deliveredCount++;
        } else {
          if (newAttempt >= 5) {
            await client.query(
              `UPDATE webhook_deliveries SET status = 'DEAD_LETTER', attempt_count = $1, response_status = $2 WHERE id = $3`,
              [newAttempt, responseStatus, row.delivery_id]
            );
          } else {
            const nextRetry = new Date(Date.now() + Math.pow(2, newAttempt) * 1000); // exponential backoff
            await client.query(
              `UPDATE webhook_deliveries SET status = 'PENDING', attempt_count = $1, next_retry_at = $2, response_status = $3 WHERE id = $4`,
              [newAttempt, nextRetry, responseStatus, row.delivery_id]
            );
          }
        }
      }

      await client.query('COMMIT');
      return deliveredCount;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
