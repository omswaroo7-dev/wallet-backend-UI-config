import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { getDbPool, closeDbPool } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedTestData } from '../src/db/seed.js';
import { OutboxSchedulerWorker } from '../src/workers/outbox-scheduler.worker.js';

describe('Subscriptions & Outbox Background Worker', () => {
  beforeEach(async () => {
    await runMigrations();
    await seedTestData();
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it('leases and processes pending outbox events', async () => {
    const pool = getDbPool();
    await pool.query(
      `INSERT INTO outbox_events (id, event_type, aggregate_type, aggregate_id, payload, status)
       VALUES ('evt_test_1', 'payment.completed', 'payment', 'pay_1', '{}', 'PENDING')`
    );

    const processed = await OutboxSchedulerWorker.processOutboxBatch(10);
    expect(processed).toBe(1);

    const evtRes = await pool.query(`SELECT status FROM outbox_events WHERE id = 'evt_test_1'`);
    expect(evtRes.rows[0].status).toBe('PUBLISHED');
  });

  it('executes due recurring subscriptions without double-charging', async () => {
    const pool = getDbPool();

    // 1. Setup product & plan
    await pool.query(
      `INSERT INTO products (id, merchant_account_id, name) VALUES ('prod_1', 'acct_dev_bob_20000000000', 'SaaS Sub')`
    );
    await pool.query(
      `INSERT INTO plans (id, product_id, name, interval, amount_minor, currency) VALUES ('plan_1', 'prod_1', 'Monthly Plan', 'monthly', 1500, 'USD')`
    );

    // 2. Setup subscription due 1 hour ago
    const pastDate = new Date(Date.now() - 3600 * 1000);
    await pool.query(
      `INSERT INTO subscriptions (id, subscriber_wallet_id, plan_id, status, next_billing_at)
       VALUES ('sub_1', 'wal_dev_alice_100000000000', 'plan_1', 'ACTIVE', $1)`,
      [pastDate.toISOString()]
    );

    // 3. Process due subscriptions
    const executed = await OutboxSchedulerWorker.processDueSubscriptions(new Date());
    expect(executed).toBe(1);

    // Verify balance debited
    const aliceRes = await pool.query(`SELECT available_balance_minor FROM wallets WHERE id = 'wal_dev_alice_100000000000'`);
    expect(aliceRes.rows[0].available_balance_minor).toBe('98500'); // 100000 - 1500

    // Verify sub schedule bumped forward
    const subRes = await pool.query(`SELECT next_billing_at FROM subscriptions WHERE id = 'sub_1'`);
    expect(new Date(subRes.rows[0].next_billing_at).getTime()).toBeGreaterThan(Date.now());

    // 4. Run second worker execution - should execute 0 because next_billing_at is in the future
    const executedSecond = await OutboxSchedulerWorker.processDueSubscriptions(new Date());
    expect(executedSecond).toBe(0);
  });
});
