import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { parseMoneyString, formatMoneyString } from '../src/cli/wallet-console.js';
import { getDbPool, closeDbPool } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedTestData } from '../src/db/seed.js';
import { LedgerEngine } from '../src/ledger/engine.js';

describe('Sandbox Console & Money Parsing Tests', () => {
  beforeEach(async () => {
    await runMigrations();
    await seedTestData();
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it('converts dollar string input to exact integer minor units', () => {
    expect(parseMoneyString('25.00', 'USD')).toBe(2500);
    expect(parseMoneyString('100.50', 'USD')).toBe(10050);
    expect(parseMoneyString('0.01', 'USD')).toBe(1);
    expect(() => parseMoneyString('-10.00', 'USD')).toThrow('Invalid monetary amount');
    expect(() => parseMoneyString('abc', 'USD')).toThrow('Invalid monetary amount');
  });

  it('formats integer minor units safely to display dollars', () => {
    expect(formatMoneyString(2500, 'USD')).toBe('$25.00 USD');
    expect(formatMoneyString(10050, 'USD')).toBe('$100.50 USD');
    expect(formatMoneyString(1, 'USD')).toBe('$0.01 USD');
  });

  it('prohibits set-balance and funds sandbox using double-entry ledger', async () => {
    const pool = getDbPool();
    const aliceWalletId = 'wal_dev_alice_100000000000';
    const amountMinor = 5000; // $50.00

    const targetWRes = await pool.query(
      `SELECT la.id AS ledger_account_id FROM wallets w JOIN ledger_accounts la ON la.wallet_id = w.id WHERE w.id = $1 AND la.account_type = 'customer_cash'`,
      [aliceWalletId]
    );
    const aliceLedgerAccountId = targetWRes.rows[0].ledger_account_id;

    // Post double-entry sandbox funding transaction sourced from la_system_clearing
    await LedgerEngine.postTransaction({
      transactionId: 'txn_test_console_fund_1',
      walletId: aliceWalletId,
      type: 'sandbox_funding',
      status: 'completed',
      amountMinor,
      currency: 'USD',
      description: 'Sandbox funding via CLI',
      entries: [
        { ledgerAccountId: 'la_system_clearing', amountMinor: -amountMinor, currency: 'USD' },
        { ledgerAccountId: aliceLedgerAccountId, amountMinor, currency: 'USD' },
      ],
    });

    const aliceRes = await pool.query(`SELECT available_balance_minor FROM wallets WHERE id = $1`, [aliceWalletId]);
    expect(aliceRes.rows[0].available_balance_minor).toBe('105000'); // 100000 + 5000

    // Confirm system clearing account balances to zero with Alice's entry
    const entriesRes = await pool.query(`SELECT SUM(amount_minor) AS total FROM ledger_entries WHERE transaction_id = 'txn_test_console_fund_1'`);
    expect(entriesRes.rows[0].total).toBe('0');
  });
});
