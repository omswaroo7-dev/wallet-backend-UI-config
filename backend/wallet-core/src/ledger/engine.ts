import pg from 'pg';
import { getDbPool } from '../db/client.js';

export interface LedgerEntryInput {
  ledgerAccountId: string;
  amountMinor: bigint | number;
  currency: string;
  entryOrder?: number;
}

export interface PostTransactionParams {
  transactionId: string;
  walletId: string;
  type: string;
  status: 'completed' | 'pending' | 'failed' | 'cancelled' | 'reversed';
  amountMinor: bigint | number;
  currency: string;
  description?: string;
  referenceId?: string;
  metadata?: Record<string, unknown>;
  entries: LedgerEntryInput[];
  client?: pg.PoolClient;
}

export class LedgerEngine {
  /**
   * Posts a financial transaction with balanced double-entry ledger entries.
   * Invariant: SUM(entries.amountMinor) MUST EQUAL ZERO.
   */
  static async postTransaction(params: PostTransactionParams): Promise<void> {
    const pool = getDbPool();
    const client = params.client || (await pool.connect());
    const isExternalTx = !params.client;

    try {
      if (isExternalTx) {
        await client.query('BEGIN');
      }

      // 1. Verify double-entry ledger invariant: SUM(entries) == 0
      let sum = 0n;
      for (const entry of params.entries) {
        sum += BigInt(entry.amountMinor);
      }

      if (sum !== 0n) {
        throw new Error(`Double-entry accounting invariant violated: Entries sum to ${sum}, must sum to 0.`);
      }

      // 2. Insert transaction record
      await client.query(
        `INSERT INTO transactions (id, wallet_id, type, status, amount_minor, currency, description, reference_id, metadata, posted_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())`,
        [
          params.transactionId,
          params.walletId,
          params.type,
          params.status,
          params.amountMinor.toString(),
          params.currency,
          params.description || null,
          params.referenceId || null,
          params.metadata ? JSON.stringify(params.metadata) : null,
        ]
      );

      // 3. Insert ledger entries
      for (let i = 0; i < params.entries.length; i++) {
        const entry = params.entries[i];
        const entryId = `le_${params.transactionId}_${i}`;
        await client.query(
          `INSERT INTO ledger_entries (id, transaction_id, ledger_account_id, amount_minor, currency, entry_order)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            entryId,
            params.transactionId,
            entry.ledgerAccountId,
            entry.amountMinor.toString(),
            entry.currency,
            entry.entryOrder ?? i,
          ]
        );
      }

      // 4. Update materialized balances for affected customer wallets
      for (const entry of params.entries) {
        const res = await client.query(
          `SELECT wallet_id FROM ledger_accounts WHERE id = $1 AND wallet_id IS NOT NULL`,
          [entry.ledgerAccountId]
        );
        if (res.rows.length > 0) {
          const walletId = res.rows[0].wallet_id;
          await client.query(
            `UPDATE wallets
             SET available_balance_minor = available_balance_minor + $1,
                 updated_at = NOW()
             WHERE id = $2`,
            [entry.amountMinor.toString(), walletId]
          );
        }
      }

      if (isExternalTx) {
        await client.query('COMMIT');
      }
    } catch (err) {
      if (isExternalTx) {
        await client.query('ROLLBACK');
      }
      throw err;
    } finally {
      if (isExternalTx) {
        client.release();
      }
    }
  }
}
