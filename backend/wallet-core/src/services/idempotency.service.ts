import crypto from 'crypto';
import { getDbPool } from '../db/client.js';

export interface IdempotencyResult<T> {
  cachedResponse?: { code: number; body: T };
  isNew: boolean;
}

export class IdempotencyService {
  /**
   * Checks or registers an idempotency key.
   * - If key exists with SAME request hash: returns cached response (if ready) or throws if in-flight.
   * - If key exists with DIFFERENT request hash: throws 422 CONFLICT.
   * - If key does not exist: locks and inserts key in PROCESSING state.
   */
  static async processKey<T>(
    actorId: string,
    key: string,
    requestPath: string,
    requestPayload: unknown
  ): Promise<IdempotencyResult<T>> {
    const pool = getDbPool();
    const requestHash = crypto.createHash('sha256').update(JSON.stringify(requestPayload || {})).digest('hex');
    const id = `idemp_${crypto.randomUUID()}`;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const selectRes = await client.query(
        `SELECT request_hash, status, response_code, response_body
         FROM idempotency_keys
         WHERE actor_id = $1 AND key = $2
         FOR UPDATE`,
        [actorId, key]
      );

      if (selectRes.rows.length > 0) {
        const row = selectRes.rows[0];
        if (row.request_hash !== requestHash) {
          await client.query('ROLLBACK');
          throw new Error('IDEMPOTENCY_KEY_REUSE_PAYLOAD_MISMATCH: Same Idempotency-Key sent with different payload');
        }

        if (row.status === 'COMPLETED') {
          await client.query('COMMIT');
          return {
            cachedResponse: {
              code: row.response_code,
              body: row.response_body as T,
            },
            isNew: false,
          };
        } else {
          await client.query('ROLLBACK');
          throw new Error('IDEMPOTENCY_CONCURRENT_REQUEST: Request with this Idempotency-Key is currently processing');
        }
      }

      // Insert new processing key
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h expiration
      await client.query(
        `INSERT INTO idempotency_keys (id, key, actor_id, request_path, request_hash, status, expires_at)
         VALUES ($1, $2, $3, $4, $5, 'PROCESSING', $6)`,
        [id, key, actorId, requestPath, requestHash, expiresAt]
      );

      await client.query('COMMIT');
      return { isNew: true };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  static async saveResponse(actorId: string, key: string, responseCode: number, responseBody: unknown): Promise<void> {
    const pool = getDbPool();
    await pool.query(
      `UPDATE idempotency_keys
       SET status = 'COMPLETED',
           response_code = $1,
           response_body = $2
       WHERE actor_id = $3 AND key = $4`,
      [responseCode, JSON.stringify(responseBody), actorId, key]
    );
  }
}
