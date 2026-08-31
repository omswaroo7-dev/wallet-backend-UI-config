import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { getDbPool, closeDbPool } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedTestData } from '../src/db/seed.js';
import { LedgerEngine } from '../src/ledger/engine.js';
import { reconcileBalances } from '../src/db/reconcile.js';

describe('Double-Entry Ledger Engine & Reconciliation', () => {
  beforeEach(async () => {
    await runMigrations();
    await seedTestData();
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it('rejects un-balanced ledger entries (SUM != 0)', async () => {
    await expect(
      LedgerEngine.postTransaction({
        transactionId: 'txn_test_unbalanced',
        walletId: 'wal_dev_alice_100000000000',
        type: 'transfer',
        status: 'completed',
        amountMinor: 1000,
        currency: 'USD',
        entries: [
          { ledgerAccountId: 'la_alice_cash', amountMinor: -1000, currency: 'USD' },
          { ledgerAccountId: 'la_bob_cash', amountMinor: 500, currency: 'USD' }, // Sum is -500
        ],
      })
    ).rejects.toThrow('Double-entry accounting invariant violated');
  });

  it('rejects direct SQL insertion of un-balanced entries via DB deferred constraint trigger', async () => {
    const pool = getDbPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO transactions (id, wallet_id, type, status, amount_minor, currency)
         VALUES ('txn_sql_bypass', 'wal_dev_alice_100000000000', 'transfer', 'completed', 1000, 'USD')`
      );
      await client.query(
        `INSERT INTO ledger_entries (id, transaction_id, ledger_account_id, amount_minor, currency)
         VALUES ('le_bypass_1', 'txn_sql_bypass', 'la_alice_cash', -1000, 'USD')`
      );
      await client.query(
        `INSERT INTO ledger_entries (id, transaction_id, ledger_account_id, amount_minor, currency)
         VALUES ('le_bypass_2', 'txn_sql_bypass', 'la_bob_cash', 900, 'USD')` // Sum is -100
      );
      await expect(client.query('COMMIT')).rejects.toThrow('Database Invariant Violation');
    } finally {
      client.release();
    }
  });

  it('successfully posts balanced double-entry transaction and reconciles balances', async () => {
    await LedgerEngine.postTransaction({
      transactionId: 'txn_test_balanced_1',
      walletId: 'wal_dev_alice_100000000000',
      type: 'transfer',
      status: 'completed',
      amountMinor: 2000,
      currency: 'USD',
      entries: [
        { ledgerAccountId: 'la_alice_cash', amountMinor: -2000, currency: 'USD' },
        { ledgerAccountId: 'la_bob_cash', amountMinor: 2000, currency: 'USD' },
      ],
    });

    const pool = getDbPool();
    const aliceRes = await pool.query(`SELECT available_balance_minor FROM wallets WHERE id = 'wal_dev_alice_100000000000'`);
    const bobRes = await pool.query(`SELECT available_balance_minor FROM wallets WHERE id = 'wal_dev_bob_200000000000'`);

    expect(aliceRes.rows[0].available_balance_minor).toBe('98000'); // 100000 - 2000
    expect(bobRes.rows[0].available_balance_minor).toBe('52000');   // 50000 + 2000

    const results = await reconcileBalances();
    expect(results.every(r => r.reconciled)).toBe(true);
  });

  it('blocks direct UPDATE or DELETE on posted ledger_entries (DB trigger)', async () => {
    await LedgerEngine.postTransaction({
      transactionId: 'txn_test_immutable',
      walletId: 'wal_dev_alice_100000000000',
      type: 'transfer',
      status: 'completed',
      amountMinor: 1000,
      currency: 'USD',
      entries: [
        { ledgerAccountId: 'la_alice_cash', amountMinor: -1000, currency: 'USD' },
        { ledgerAccountId: 'la_bob_cash', amountMinor: 1000, currency: 'USD' },
      ],
    });

    const pool = getDbPool();
    await expect(
      pool.query(`UPDATE ledger_entries SET amount_minor = -9999 WHERE id = 'le_txn_test_immutable_0'`)
    ).rejects.toThrow('Immutable financial history');

    await expect(
      pool.query(`DELETE FROM ledger_entries WHERE id = 'le_txn_test_immutable_0'`)
    ).rejects.toThrow('Immutable financial history');
  });
});
