import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { getDbPool, closeDbPool } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedTestData } from '../src/db/seed.js';
import { PaymentEngine } from '../src/services/payment.service.js';
import { IdempotencyService } from '../src/services/idempotency.service.js';
import { RefundService } from '../src/services/orders-refunds.service.js';
import { OutboxSchedulerWorker } from '../src/workers/outbox-scheduler.worker.js';
import { getDevActorContext } from '../src/types/actor.js';

describe('Real PostgreSQL Concurrency Test Suite', () => {
  const actor = getDevActorContext();

  beforeEach(async () => {
    await runMigrations();
    await seedTestData();
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it('TEST 1: 100 concurrent balance reads without corruption or deadlock', async () => {
    const pool = getDbPool();
    const reads = Array.from({ length: 100 }, () =>
      pool.query(`SELECT available_balance_minor FROM wallets WHERE id = 'wal_dev_alice_100000000000'`)
    );

    const results = await Promise.all(reads);
    expect(results.length).toBe(100);
    results.forEach(res => {
      expect(res.rows[0].available_balance_minor).toBe('100000');
    });
  });

  it('TEST 2: 20 simultaneous payments from one wallet ($100 each, total available $1000) prevents overspending', async () => {
    // Prepare 20 payment intents of $100 (10000 minor units) each
    const paymentIds: string[] = [];
    for (let i = 0; i < 20; i++) {
      const pid = await PaymentEngine.preparePayment(actor, {
        senderWalletId: 'wal_dev_alice_100000000000',
        recipientWalletId: 'wal_dev_bob_200000000000',
        amountMinor: 10000,
        currency: 'USD',
      });
      paymentIds.push(pid);
    }

    // Fire all 20 submissions simultaneously over real PostgreSQL connections
    const submitPromises = paymentIds.map(pid =>
      PaymentEngine.submitPayment(actor, pid).catch(err => err.message)
    );

    const results = await Promise.all(submitPromises);
    const successes = results.filter(r => typeof r === 'object' && r.status === 'COMPLETED');
    const failures = results.filter(r => typeof r === 'string' && r.includes('INSUFFICIENT_FUNDS'));

    expect(successes.length).toBe(10); // Exactly 10 x $100 = $1000 spent
    expect(failures.length).toBe(10);  // Exactly 10 rejected

    const pool = getDbPool();
    const aliceRes = await pool.query(`SELECT available_balance_minor FROM wallets WHERE id = 'wal_dev_alice_100000000000'`);
    expect(aliceRes.rows[0].available_balance_minor).toBe('0'); // Final balance strictly 0, never negative
  });

  it('TEST 3: Bidirectional concurrent transfers (A->B and B->A) avoid deadlocks via deterministic locking order', async () => {
    const iterations = 10;
    const transfers: Promise<any>[] = [];

    for (let i = 0; i < iterations; i++) {
      // Alice -> Bob
      transfers.push(
        (async () => {
          const pid = await PaymentEngine.preparePayment(actor, {
            senderWalletId: 'wal_dev_alice_100000000000',
            recipientWalletId: 'wal_dev_bob_200000000000',
            amountMinor: 100,
            currency: 'USD',
          });
          return PaymentEngine.submitPayment(actor, pid);
        })()
      );

      // Bob -> Alice
      transfers.push(
        (async () => {
          const pid = await PaymentEngine.preparePayment(actor, {
            senderWalletId: 'wal_dev_bob_200000000000',
            recipientWalletId: 'wal_dev_alice_100000000000',
            amountMinor: 100,
            currency: 'USD',
          });
          return PaymentEngine.submitPayment(actor, pid);
        })()
      );
    }

    const results = await Promise.all(transfers);
    expect(results.length).toBe(20);
    expect(results.every(r => r.status === 'COMPLETED')).toBe(true);
  });

  it('TEST 4: 20 identical payment submissions with same Idempotency-Key produce exactly ONE financial effect', async () => {
    const idempotencyKey = 'race_idemp_key_9999';
    const body = {
      recipientId: 'wal_dev_bob_200000000000',
      amountMinor: 2500,
      currency: 'USD',
    };

    // First process key to acquire processing lock
    const p1 = IdempotencyService.processKey(actor.userId, idempotencyKey, '/api/v1/payments', body);

    // Concurrent attempts with same key should fail with processing error or return completed response
    const concurrentReqs = Array.from({ length: 19 }, () =>
      IdempotencyService.processKey(actor.userId, idempotencyKey, '/api/v1/payments', body).catch(err => err.message)
    );

    const [firstResult, ...otherResults] = await Promise.all([p1, ...concurrentReqs]);

    expect(firstResult.isNew).toBe(true);
    otherResults.forEach(r => {
      expect(typeof r === 'string' && r.includes('IDEMPOTENCY_CONCURRENT_REQUEST')).toBe(true);
    });

    // Submit payment once
    const paymentId = await PaymentEngine.preparePayment(actor, {
      senderWalletId: actor.walletId,
      recipientWalletId: body.recipientId,
      amountMinor: body.amountMinor,
      currency: body.currency,
    });
    const result = await PaymentEngine.submitPayment(actor, paymentId);
    await IdempotencyService.saveResponse(actor.userId, idempotencyKey, 200, result);

    // Subsequent call returns cached response cleanly
    const cached = await IdempotencyService.processKey<any>(actor.userId, idempotencyKey, '/api/v1/payments', body);
    expect(cached.isNew).toBe(false);
    expect(cached.cachedResponse?.body.paymentId).toBe(paymentId);
  });

  it('TEST 5: Concurrent partial refunds never exceed captured payment total', async () => {
    // Capture $100.00 (10000 minor units) payment
    const paymentId = await PaymentEngine.preparePayment(actor, {
      senderWalletId: 'wal_dev_alice_100000000000',
      recipientWalletId: 'wal_dev_bob_200000000000',
      amountMinor: 10000,
      currency: 'USD',
    });
    await PaymentEngine.submitPayment(actor, paymentId);

    // Attempt 5 simultaneous refunds of $30.00 (3000 minor units) each.
    // Total attempted = $150.00. Max allowable = $100.00. Max successful must be 3 ($90.00).
    const refundPromises = Array.from({ length: 5 }, () =>
      RefundService.refundPayment(actor, paymentId, 3000, 'Concurrent refund test').catch(err => err.message)
    );

    const results = await Promise.all(refundPromises);
    const successes = results.filter(r => typeof r === 'object' && r.status === 'COMPLETED');
    const failures = results.filter(r => typeof r === 'string' && r.includes('REFUND_EXCEEDS_CAPTURED_AMOUNT'));

    expect(successes.length).toBe(3);
    expect(failures.length).toBe(2);
  });

  it('TEST 6: Dual scheduler workers competing for same due subscription execute exactly once', async () => {
    const pool = getDbPool();
    await pool.query(`INSERT INTO products (id, merchant_account_id, name) VALUES ('prod_race', 'acct_dev_bob_20000000000', 'Race Sub')`);
    await pool.query(`INSERT INTO plans (id, product_id, name, interval, amount_minor, currency) VALUES ('plan_race', 'prod_race', 'Plan', 'monthly', 2000, 'USD')`);

    const pastDate = new Date(Date.now() - 3600 * 1000);
    await pool.query(
      `INSERT INTO subscriptions (id, subscriber_wallet_id, plan_id, status, next_billing_at)
       VALUES ('sub_race_1', 'wal_dev_alice_100000000000', 'plan_race', 'ACTIVE', $1)`,
      [pastDate.toISOString()]
    );

    // Fire 2 workers concurrently using SKIP LOCKED
    const [w1, w2] = await Promise.all([
      OutboxSchedulerWorker.processDueSubscriptions(new Date()),
      OutboxSchedulerWorker.processDueSubscriptions(new Date()),
    ]);

    // Exactly one worker claims and processes the subscription
    expect(w1 + w2).toBe(1);
  });
});
