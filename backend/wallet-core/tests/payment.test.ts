import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { getDbPool, closeDbPool } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedTestData } from '../src/db/seed.js';
import { PaymentEngine } from '../src/services/payment.service.js';
import { IdempotencyService } from '../src/services/idempotency.service.js';
import { getDevActorContext } from '../src/types/actor.js';

describe('Payment Engine & Idempotency Service', () => {
  const actor = getDevActorContext();

  beforeEach(async () => {
    await runMigrations();
    await seedTestData();
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it('prepares and submits payment cleanly', async () => {
    const paymentId = await PaymentEngine.preparePayment(actor, {
      senderWalletId: 'wal_dev_alice_100000000000',
      recipientWalletId: 'wal_dev_bob_200000000000',
      amountMinor: 5000, // $50.00
      currency: 'USD',
    });

    const result = await PaymentEngine.submitPayment(actor, paymentId);
    expect(result.status).toBe('COMPLETED');
    expect(result.amountMinor).toBe(5000);

    const pool = getDbPool();
    const aliceRes = await pool.query(`SELECT available_balance_minor FROM wallets WHERE id = 'wal_dev_alice_100000000000'`);
    const bobRes = await pool.query(`SELECT available_balance_minor FROM wallets WHERE id = 'wal_dev_bob_200000000000'`);

    expect(aliceRes.rows[0].available_balance_minor).toBe('95000'); // 100000 - 5000
    expect(bobRes.rows[0].available_balance_minor).toBe('55000');   // 50000 + 5000
  });

  it('prevents overspending when available balance is insufficient', async () => {
    const paymentId = await PaymentEngine.preparePayment(actor, {
      senderWalletId: 'wal_dev_alice_100000000000',
      recipientWalletId: 'wal_dev_bob_200000000000',
      amountMinor: 200000, // $2000.00 (Alice has $1000.00)
      currency: 'USD',
    });

    await expect(PaymentEngine.submitPayment(actor, paymentId)).rejects.toThrow('INSUFFICIENT_FUNDS');
  });

  it('handles idempotency key reuse and returns cached response', async () => {
    const key = 'idemp_key_test_123';
    const payload = { amount: 1000 };

    const firstCheck = await IdempotencyService.processKey(actor.userId, key, '/v1/payments', payload);
    expect(firstCheck.isNew).toBe(true);

    await IdempotencyService.saveResponse(actor.userId, key, 200, { paymentId: 'pay_123', status: 'COMPLETED' });

    const secondCheck = await IdempotencyService.processKey<{ paymentId: string; status: string }>(actor.userId, key, '/v1/payments', payload);
    expect(secondCheck.isNew).toBe(false);
    expect(secondCheck.cachedResponse?.body.paymentId).toBe('pay_123');
  });

  it('rejects idempotency key reuse when payload differs', async () => {
    const key = 'idemp_key_mismatch';
    await IdempotencyService.processKey(actor.userId, key, '/v1/payments', { amount: 1000 });
    await IdempotencyService.saveResponse(actor.userId, key, 200, { status: 'OK' });

    await expect(
      IdempotencyService.processKey(actor.userId, key, '/v1/payments', { amount: 2000 })
    ).rejects.toThrow('IDEMPOTENCY_KEY_REUSE_PAYLOAD_MISMATCH');
  });
});
