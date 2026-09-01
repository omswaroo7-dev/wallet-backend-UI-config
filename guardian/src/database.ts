import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import type { GuardianTransactionInput, MerchantIntelligence, TransactionIntelligence } from './types.ts';

export interface GuardianDatabaseOptions { filename?: string; }

function defaultFilename(): string {
  return path.join(os.homedir(), '.wallet', 'guardian.sqlite');
}

function parseJson<T>(value: unknown): T | null {
  if (typeof value !== 'string') return null;
  try { return JSON.parse(value) as T; } catch { return null; }
}

export class GuardianDatabase {
  readonly db: DatabaseSync;

  constructor(options: GuardianDatabaseOptions = {}) {
    const filename = options.filename || defaultFilename();
    if (filename !== ':memory:') fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(filename);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    this.migrate();
  }

  close(): void { this.db.close(); }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS merchant_cache (
        normalized_merchant TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        expires_at TEXT
      );
      CREATE TABLE IF NOT EXISTS merchant_aliases (
        alias TEXT PRIMARY KEY,
        normalized_merchant TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS transactions (
        transaction_id TEXT PRIMARY KEY,
        wallet_id TEXT NOT NULL,
        normalized_merchant TEXT NOT NULL,
        created_at TEXT NOT NULL,
        currency TEXT NOT NULL,
        amount_minor INTEGER NOT NULL,
        status TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        intelligence_json TEXT,
        first_seen_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_transactions_wallet_created ON transactions(wallet_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_transactions_merchant_created ON transactions(wallet_id, normalized_merchant, created_at DESC);
      CREATE TABLE IF NOT EXISTS research_queue (
        normalized_merchant TEXT PRIMARY KEY,
        state TEXT NOT NULL CHECK(state IN ('queued','running','failed')),
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        queued_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  getMerchant(normalizedMerchant: string): MerchantIntelligence | null {
    const row = this.db.prepare('SELECT payload_json, expires_at FROM merchant_cache WHERE normalized_merchant = ?').get(normalizedMerchant) as { payload_json?: string; expires_at?: string } | undefined;
    if (!row?.payload_json) return null;
    if (row.expires_at && Date.parse(row.expires_at) < Date.now()) return null;
    return parseJson<MerchantIntelligence>(row.payload_json);
  }

  saveMerchant(intel: MerchantIntelligence): void {
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO merchant_cache(normalized_merchant,payload_json,updated_at,expires_at)
      VALUES(?,?,?,?) ON CONFLICT(normalized_merchant) DO UPDATE SET payload_json=excluded.payload_json,updated_at=excluded.updated_at,expires_at=excluded.expires_at`)
      .run(intel.normalizedMerchant, JSON.stringify(intel), now, intel.expiresAt || null);
  }

  queueResearch(normalizedMerchant: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO research_queue(normalized_merchant,state,attempts,queued_at,updated_at)
      VALUES(?,'queued',0,?,?) ON CONFLICT(normalized_merchant) DO UPDATE SET state=CASE WHEN research_queue.state='running' THEN research_queue.state ELSE 'queued' END,updated_at=excluded.updated_at`)
      .run(normalizedMerchant, now, now);
  }

  claimResearch(): string | null {
    const row = this.db.prepare("SELECT normalized_merchant FROM research_queue WHERE state IN ('queued','failed') AND attempts < 3 ORDER BY queued_at ASC LIMIT 1").get() as { normalized_merchant?: string } | undefined;
    if (!row?.normalized_merchant) return null;
    this.db.prepare("UPDATE research_queue SET state='running', attempts=attempts+1, updated_at=? WHERE normalized_merchant=?").run(new Date().toISOString(), row.normalized_merchant);
    return row.normalized_merchant;
  }

  completeResearch(normalizedMerchant: string): void {
    this.db.prepare('DELETE FROM research_queue WHERE normalized_merchant=?').run(normalizedMerchant);
  }

  failResearch(normalizedMerchant: string, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.db.prepare("UPDATE research_queue SET state='failed', last_error=?, updated_at=? WHERE normalized_merchant=?").run(message.slice(0, 500), new Date().toISOString(), normalizedMerchant);
  }

  researchQueueCount(): number {
    const row = this.db.prepare("SELECT COUNT(*) AS count FROM research_queue WHERE state IN ('queued','running','failed')").get() as { count?: number };
    return Number(row?.count || 0);
  }

  upsertTransaction(input: GuardianTransactionInput, normalizedMerchant: string, intelligence?: TransactionIntelligence): void {
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO transactions(transaction_id,wallet_id,normalized_merchant,created_at,currency,amount_minor,status,payload_json,intelligence_json,first_seen_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(transaction_id) DO UPDATE SET wallet_id=excluded.wallet_id,normalized_merchant=excluded.normalized_merchant,created_at=excluded.created_at,currency=excluded.currency,amount_minor=excluded.amount_minor,status=excluded.status,payload_json=excluded.payload_json,intelligence_json=COALESCE(excluded.intelligence_json,transactions.intelligence_json),updated_at=excluded.updated_at`)
      .run(input.id, input.walletId, normalizedMerchant, input.createdAt, input.currency, input.amountMinor, input.status, JSON.stringify(input), intelligence ? JSON.stringify(intelligence) : null, now, now);
  }

  saveIntelligence(transactionId: string, intelligence: TransactionIntelligence): void {
    this.db.prepare('UPDATE transactions SET intelligence_json=?, updated_at=? WHERE transaction_id=?').run(JSON.stringify(intelligence), new Date().toISOString(), transactionId);
  }

  listTransactions(walletId: string, limit = 1000): GuardianTransactionInput[] {
    const rows = this.db.prepare('SELECT payload_json FROM transactions WHERE wallet_id=? ORDER BY created_at DESC LIMIT ?').all(walletId, Math.min(5000, Math.max(1, limit))) as Array<{ payload_json: string }>;
    return rows.map((row) => parseJson<GuardianTransactionInput>(row.payload_json)).filter((value): value is GuardianTransactionInput => Boolean(value));
  }

  listMerchantTransactions(walletId: string, normalizedMerchant: string, limit = 100): GuardianTransactionInput[] {
    const rows = this.db.prepare('SELECT payload_json FROM transactions WHERE wallet_id=? AND normalized_merchant=? ORDER BY created_at DESC LIMIT ?').all(walletId, normalizedMerchant, Math.min(1000, Math.max(1, limit))) as Array<{ payload_json: string }>;
    return rows.map((row) => parseJson<GuardianTransactionInput>(row.payload_json)).filter((value): value is GuardianTransactionInput => Boolean(value));
  }

  getIntelligence(transactionId: string): TransactionIntelligence | null {
    const row = this.db.prepare('SELECT intelligence_json FROM transactions WHERE transaction_id=?').get(transactionId) as { intelligence_json?: string } | undefined;
    return parseJson<TransactionIntelligence>(row?.intelligence_json);
  }

  getIntelligenceForWallet(walletId: string, transactionId: string): TransactionIntelligence | null {
    const row = this.db.prepare('SELECT intelligence_json FROM transactions WHERE wallet_id=? AND transaction_id=?').get(walletId, transactionId) as { intelligence_json?: string } | undefined;
    return parseJson<TransactionIntelligence>(row?.intelligence_json);
  }

  listIntelligence(walletId: string, limit = 500): TransactionIntelligence[] {
    const rows = this.db.prepare('SELECT intelligence_json FROM transactions WHERE wallet_id=? AND intelligence_json IS NOT NULL ORDER BY created_at DESC LIMIT ?').all(walletId, Math.min(5000, Math.max(1, limit))) as Array<{ intelligence_json: string }>;
    return rows.map((row) => parseJson<TransactionIntelligence>(row.intelligence_json)).filter((value): value is TransactionIntelligence => Boolean(value));
  }


  clearWalletIntelligence(walletId: string): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM transactions WHERE wallet_id=?').run(walletId);
      // Public merchant intelligence is shared across local wallets. Only prune cache/queue
      // entries that are no longer referenced by any remaining wallet transaction.
      this.db.exec(`
        DELETE FROM research_queue
        WHERE normalized_merchant NOT IN (SELECT DISTINCT normalized_merchant FROM transactions);
        DELETE FROM merchant_aliases
        WHERE normalized_merchant NOT IN (SELECT DISTINCT normalized_merchant FROM transactions);
        DELETE FROM merchant_cache
        WHERE normalized_merchant NOT IN (SELECT DISTINCT normalized_merchant FROM transactions);
      `);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  countCompaniesUnderstood(walletId: string): number {
    const row = this.db.prepare("SELECT COUNT(DISTINCT normalized_merchant) AS count FROM transactions WHERE wallet_id=? AND intelligence_json IS NOT NULL AND normalized_merchant <> 'UNKNOWN'").get(walletId) as { count?: number };
    return Number(row?.count || 0);
  }

  firstSeenMerchantCount(walletId: string, sinceIso: string): number {
    const row = this.db.prepare(`SELECT COUNT(*) AS count FROM (
      SELECT normalized_merchant, MIN(created_at) AS first_created FROM transactions WHERE wallet_id=? GROUP BY normalized_merchant
    ) WHERE first_created >= ?`).get(walletId, sinceIso) as { count?: number };
    return Number(row?.count || 0);
  }
}
