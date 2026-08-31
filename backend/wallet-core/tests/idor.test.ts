import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { getDbPool, closeDbPool } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedTestData } from '../src/db/seed.js';
import { PaymentEngine } from '../src/services/payment.service.js';
import { RefundService, ReversalService, OrderService } from '../src/services/orders-refunds.service.js';
import { ActorContext } from '../src/types/actor.js';

describe('IDOR / BOLA Authorization Verification Tests', () => {
  const aliceActor: ActorContext = {
    userId: 'usr_dev_alice_1000000000000',
    accountId: 'acct_dev_alice_10000000000',
    walletId: 'wal_dev_alice_100000000000',
    assuranceLevel: 2,
    scopes: ['payments:create'],
    environment: 'test',
  };

  const bobActor: ActorContext = {
    userId: 'usr_dev_bob_20000000000000',
    accountId: 'acct_dev_bob_20000000000',
    walletId: 'wal_dev_bob_200000000000',
    assuranceLevel: 2,
    scopes: ['payments:create'],
    environment: 'test',
  };

  const eveActor: ActorContext = {
    userId: 'usr_dev_eve_30000000000000',
    accountId: 'acct_dev_eve_30000000000',
    walletId: 'wal_dev_eve_300000000000',
    assuranceLevel: 1,
    scopes: ['payments:create'],
    environment: 'test',
  };

  beforeEach(async () => {
    await runMigrations();
    await seedTestData();
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it('rejects payment preparation when actor does not own sender wallet', async () => {
    await expect(
      PaymentEngine.preparePayment(eveActor, {
        senderWalletId: 'wal_dev_alice_100000000000', // Eve trying to spend Alice's wallet
        recipientWalletId: 'wal_dev_bob_200000000000',
        amountMinor: 1000,
        currency: 'USD',
      })
    ).rejects.toThrow('FORBIDDEN_WALLET_ACCESS');
  });

  it('rejects payment submission when unauthorized actor attempts to submit another user payment intent', async () => {
    // Alice prepares payment
    const pid = await PaymentEngine.preparePayment(aliceActor, {
      senderWalletId: 'wal_dev_alice_100000000000',
      recipientWalletId: 'wal_dev_bob_200000000000',
      amountMinor: 1000,
      currency: 'USD',
    });

    // Eve attempts to submit Alice's payment intent
    await expect(PaymentEngine.submitPayment(eveActor, pid)).rejects.toThrow('FORBIDDEN_PAYMENT_SUBMIT');
  });

  it('rejects refund request from an unauthorized third-party actor', async () => {
    const pid = await PaymentEngine.preparePayment(aliceActor, {
      senderWalletId: 'wal_dev_alice_100000000000',
      recipientWalletId: 'wal_dev_bob_200000000000',
      amountMinor: 5000,
      currency: 'USD',
    });
    await PaymentEngine.submitPayment(aliceActor, pid);

    // Eve attempts to trigger a refund for Alice and Bob's payment
    await expect(RefundService.refundPayment(eveActor, pid, 1000)).rejects.toThrow('FORBIDDEN_REFUND');
  });
});
