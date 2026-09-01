import crypto from 'crypto';
import { getDbPool } from '../db/client.js';
import { PaymentEngine } from '../services/payment.service.js';
import { getDevActorContext } from '../types/actor.js';

export class OutboxSchedulerWorker {
  /**
   * Processes pending outbox events with SKIP LOCKED leasing.
   */
  static async processOutboxBatch(batchSize = 10): Promise<number> {
    const pool = getDbPool();
    const client = await pool.connect();
    let processedCount = 0;

    try {
      await client.query('BEGIN');

      const selectRes = await client.query(
        `SELECT id, event_type, aggregate_type, aggregate_id, payload
         FROM outbox_events
         WHERE status = 'PENDING'
         ORDER BY created_at ASC
         LIMIT $1
         FOR UPDATE SKIP LOCKED`,
        [batchSize]
      );

      for (const event of selectRes.rows) {
        // Dispatch event (e.g. to internal listeners or webhooks queue)
        await client.query(
          `UPDATE outbox_events SET status = 'PUBLISHED' WHERE id = $1`,
          [event.id]
        );
        processedCount++;
      }

      await client.query('COMMIT');
      return processedCount;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Processes due recurring subscriptions with SKIP LOCKED leasing to prevent race conditions.
   */
  static async processDueSubscriptions(now: Date = new Date(), batchSize = 10): Promise<number> {
    const pool = getDbPool();
    const client = await pool.connect();
    const actor = getDevActorContext();
    let executedCount = 0;

    try {
      await client.query('BEGIN');

      const dueRes = await client.query(
        `SELECT s.id, s.subscriber_wallet_id, s.plan_id, s.next_billing_at, p.amount_minor, p.currency, p.interval, prod.merchant_account_id
         FROM subscriptions s
         JOIN plans p ON p.id = s.plan_id
         JOIN products prod ON prod.id = p.product_id
         WHERE s.status = 'ACTIVE' AND s.next_billing_at <= $1
         ORDER BY s.next_billing_at ASC
         LIMIT $2
         FOR UPDATE OF s SKIP LOCKED`,
        [now.toISOString(), batchSize]
      );

      for (const sub of dueRes.rows) {
        // Find merchant wallet
        const mwRes = await client.query(
          `SELECT id FROM wallets WHERE account_id = $1 AND currency = $2`,
          [sub.merchant_account_id, sub.currency]
        );

        if (mwRes.rows.length > 0) {
          const merchantWalletId = mwRes.rows[0].id;
          const paymentId = await PaymentEngine.preparePayment(actor, {
            senderWalletId: sub.subscriber_wallet_id,
            recipientWalletId: merchantWalletId,
            amountMinor: BigInt(sub.amount_minor),
            currency: sub.currency,
            note: `Subscription renewal ${sub.id}`,
          });

          await PaymentEngine.submitPayment(actor, paymentId);
        }

        // Calculate next billing timestamp calendar-safely
        const currentBilling = new Date(sub.next_billing_at);
        const nextBilling = new Date(currentBilling);
        if (sub.interval === 'weekly') {
          nextBilling.setDate(nextBilling.getDate() + 7);
        } else if (sub.interval === 'yearly') {
          nextBilling.setFullYear(nextBilling.getFullYear() + 1);
        } else {
          // monthly default
          nextBilling.setMonth(nextBilling.getMonth() + 1);
        }

        await client.query(
          `UPDATE subscriptions
           SET next_billing_at = $1,
               updated_at = NOW()
           WHERE id = $2`,
          [nextBilling.toISOString(), sub.id]
        );

        executedCount++;
      }

      await client.query('COMMIT');
      return executedCount;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
