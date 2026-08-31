import { getDbPool, closeDbPool } from './client.js';

export async function seedTestData(): Promise<void> {
  const pool = getDbPool();
  console.log('Seeding test/development database fixtures...');

  await pool.query('BEGIN');
  try {
    // Seed Users
    await pool.query(`
      INSERT INTO users (id, email, phone, full_name)
      VALUES
        ('usr_dev_alice_1000000000000', 'alice@example.com', '+15550000001', 'Alice Developer'),
        ('usr_dev_bob_20000000000000', 'bob@example.com', '+15550000002', 'Bob Merchant')
      ON CONFLICT (id) DO NOTHING;
    `);

    // Seed Accounts
    await pool.query(`
      INSERT INTO accounts (id, user_id, account_type, status)
      VALUES
        ('acct_dev_alice_10000000000', 'usr_dev_alice_1000000000000', 'personal', 'active'),
        ('acct_dev_bob_20000000000', 'usr_dev_bob_20000000000000', 'merchant', 'active')
      ON CONFLICT (id) DO NOTHING;
    `);

    // Seed Wallets
    await pool.query(`
      INSERT INTO wallets (id, account_id, currency, available_balance_minor, pending_balance_minor, reserved_balance_minor)
      VALUES
        ('wal_dev_alice_100000000000', 'acct_dev_alice_10000000000', 'USD', 100000, 0, 0), -- $1000.00
        ('wal_dev_bob_200000000000', 'acct_dev_bob_20000000000', 'USD', 50000, 0, 0)      -- $500.00
      ON CONFLICT (id) DO NOTHING;
    `);

    // Seed Ledger Accounts
    await pool.query(`
      INSERT INTO ledger_accounts (id, wallet_id, account_type, currency)
      VALUES
        ('la_alice_cash', 'wal_dev_alice_100000000000', 'customer_cash', 'USD'),
        ('la_bob_cash', 'wal_dev_bob_200000000000', 'customer_cash', 'USD'),
        ('la_system_clearing', NULL, 'system_clearing', 'USD')
      ON CONFLICT (id) DO NOTHING;
    `);

    await pool.query('COMMIT');
    console.log('Test data seeded successfully.');
  } catch (err) {
    await pool.query('ROLLBACK');
    console.error('Seed failed:', err);
    throw err;
  }
}

import { fileURLToPath } from 'url';
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seedTestData()
    .then(() => closeDbPool())
    .catch(() => process.exit(1));
}
