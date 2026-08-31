import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { getDbPool, closeDbPool } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedTestData } from '../src/db/seed.js';
import { OrderService, RefundService, ReversalService } from '../src/services/orders-refunds.service.js';
import { PaymentEngine } from '../src/services/payment.service.js';
import { getDevActorContext } from '../src/types/actor.js';

describe('Orders, Refunds & Reversals', () => {
  const actor = getDevActorContext();

  beforeEach(async () => {
    await runMigrations();
    await seedTestData();
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it('creates and captures an order', async () => {
    const order = await OrderService.createOrder(actor, {
      merchantAccountId: 'acct_dev_bob_20000000000',
      currency: 'USD',
      items: [{ name: 'Test Product', quantity: 1, unitPriceMinor: 3000 }],
      subtotalMinor: 3000,
    });

    const result = await OrderService.captureOrder(actor, order.orderId, 'wal_dev_alice_100000000000');
    expect(result.status).toBe('CAPTURED');
    expect(result.amountMinor).toBe(3000);

    const pool = getDbPool();
    const aliceRes = await pool.query(`SELECT available_balance_minor FROM wallets WHERE id = 'wal_dev_alice_100000000000'`);
    expect(aliceRes.rows[0].available_balance_minor).toBe('97000'); // 100000 - 3000
  });

  it('executes partial and full refunds while enforcing captured ceiling', async () => {
    const paymentId = await PaymentEngine.preparePayment(actor, {
      senderWalletId: 'wal_dev_alice_100000000000',
      recipientWalletId: 'wal_dev_bob_200000000000',
      amountMinor: 10000, // $100.00
      currency: 'USD',
    });
    await PaymentEngine.submitPayment(actor, paymentId);

    // Partial refund 1: $40.00
    const ref1 = await RefundService.refundPayment(actor, paymentId, 4000, 'Partial return');
    expect(ref1.status).toBe('COMPLETED');

    // Partial refund 2: $60.00 (Completes refund)
    const ref2 = await RefundService.refundPayment(actor, paymentId, 6000, 'Final return');
    expect(ref2.status).toBe('COMPLETED');

    // Attempt refund 3: $1.00 (Should fail: cumulative exceeds $100.00)
    await expect(RefundService.refundPayment(actor, paymentId, 100, 'Over refund')).rejects.toThrow('REFUND_EXCEEDS_CAPTURED_AMOUNT');
  });

  it('executes transaction reversal with compensating entries', async () => {
    const paymentId = await PaymentEngine.preparePayment(actor, {
      senderWalletId: 'wal_dev_alice_100000000000',
      recipientWalletId: 'wal_dev_bob_200000000000',
      amountMinor: 5000,
      currency: 'USD',
    });
    const payRes = await PaymentEngine.submitPayment(actor, paymentId);

    const rev = await ReversalService.reverseTransaction(actor, payRes.transactionId, 'Fraud reversal');
    expect(rev.status).toBe('REVERSED');

    const pool = getDbPool();
    const aliceRes = await pool.query(`SELECT available_balance_minor FROM wallets WHERE id = 'wal_dev_alice_100000000000'`);
    expect(aliceRes.rows[0].available_balance_minor).toBe('100000'); // Restored to 100000
  });
});
