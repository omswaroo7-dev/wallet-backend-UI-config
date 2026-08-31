import { getDbPool, closeDbPool } from './client.js';

export interface ReconciliationResult {
  walletId: string;
  currency: string;
  materializedBalance: bigint;
  ledgerDerivedBalance: bigint;
  reconciled: boolean;
}

export async function reconcileBalances(): Promise<ReconciliationResult[]> {
  const pool = getDbPool();
  console.log('Running financial ledger reconciliation check...');

  const query = `
    SELECT
      w.id AS wallet_id,
      w.currency,
      w.available_balance_minor AS materialized_balance,
      COALESCE(SUM(le.amount_minor), 0) AS ledger_derived_balance
    FROM wallets w
    LEFT JOIN ledger_accounts la ON la.wallet_id = w.id
    LEFT JOIN ledger_entries le ON le.ledger_account_id = la.id
    GROUP BY w.id, w.currency, w.available_balance_minor;
  `;

  const res = await pool.query(query);
  const results: ReconciliationResult[] = [];
  let mismatchesFound = false;

  for (const row of res.rows) {
    const materialized = BigInt(row.materialized_balance);
    const ledgerDerived = BigInt(row.ledger_derived_balance);
    const reconciled = materialized === ledgerDerived;

    if (!reconciled) {
      mismatchesFound = true;
      console.error(`RECONCILIATION MISMATCH FOR WALLET ${row.wallet_id}: Materialized=${materialized}, Ledger=${ledgerDerived}`);
    }

    results.push({
      walletId: row.wallet_id,
      currency: row.currency,
      materializedBalance: materialized,
      ledgerDerivedBalance: ledgerDerived,
      reconciled,
    });
  }

  if (mismatchesFound) {
    throw new Error('FINANCIAL RECONCILIATION FAILED: Mismatch between materialized balance and ledger entries!');
  }

  console.log('Financial reconciliation PASSED cleanly. Materialized balances match ledger entries.');
  return results;
}

import { fileURLToPath } from 'url';
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  reconcileBalances()
    .then(() => closeDbPool())
    .catch(() => process.exit(1));
}
