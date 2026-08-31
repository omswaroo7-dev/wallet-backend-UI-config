import crypto from 'crypto';
import { getDbPool } from '../db/client.js';
import { LedgerEngine } from '../ledger/engine.js';
import { ActorContext } from '../types/actor.js';

export interface PreparePaymentParams {
  senderWalletId: string;
  recipientWalletId: string;
  amountMinor: bigint | number;
  currency: string;
  note?: string;
  paymentSourceId?: string;
  quoteId?: string;
}

export interface PaymentExecutionResult {
  paymentId: string;
  transactionId: string;
  status: string;
  amountMinor: number;
  currency: string;
  senderWalletId: string;
  recipientWalletId: string;
  createdAt: string;
}

export class PaymentEngine {
  /**
   * Prepares a payment intent in CREATED or REQUIRES_AUTHORIZATION state.
   */
  static async preparePayment(actor: ActorContext, params: PreparePaymentParams): Promise<string> {
    const pool = getDbPool();

    // IDOR check: Verify actor owns sender wallet
    if (params.senderWalletId !== actor.walletId) {
      const wRes = await pool.query(`SELECT account_id FROM wallets WHERE id = $1`, [params.senderWalletId]);
      if (wRes.rows.length === 0 || wRes.rows[0].account_id !== actor.accountId) {
        throw new Error('FORBIDDEN_WALLET_ACCESS: Actor does not own the sender wallet');
      }
    }

    const paymentId = `pay_${crypto.randomUUID()}`;
    const status = params.amountMinor > 100000 ? 'REQUIRES_AUTHORIZATION' : 'CREATED';

    await pool.query(
      `INSERT INTO payment_intents (id, sender_wallet_id, recipient_wallet_id, amount_minor, currency, status, note, quote_id, payment_source_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        paymentId,
        params.senderWalletId,
        params.recipientWalletId,
        params.amountMinor.toString(),
        params.currency,
        status,
        params.note || null,
        params.quoteId || null,
        params.paymentSourceId || null,
      ]
    );

    return paymentId;
  }

  /**
   * Executes / Submits a payment intent atomically with deterministic DB locking, authorization checks, and overspend protection.
   */
  static async submitPayment(actor: ActorContext, paymentId: string): Promise<PaymentExecutionResult> {
    const pool = getDbPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // 1. Fetch payment intent with row lock
      const intentRes = await client.query(
        `SELECT id, sender_wallet_id, recipient_wallet_id, amount_minor, currency, status
         FROM payment_intents
         WHERE id = $1 FOR UPDATE`,
        [paymentId]
      );

      if (intentRes.rows.length === 0) {
        throw new Error(`PAYMENT_NOT_FOUND: Payment intent ${paymentId} does not exist`);
      }

      const intent = intentRes.rows[0];

      // IDOR / BOLA Check: Verify actor owns the sender wallet for this payment intent
      if (intent.sender_wallet_id !== actor.walletId) {
        const wCheck = await client.query(`SELECT account_id FROM wallets WHERE id = $1`, [intent.sender_wallet_id]);
        if (wCheck.rows.length === 0 || wCheck.rows[0].account_id !== actor.accountId) {
          throw new Error('FORBIDDEN_PAYMENT_SUBMIT: Actor is not authorized to submit this payment intent');
        }
      }

      if (intent.status === 'COMPLETED') {
        throw new Error('PAYMENT_ALREADY_COMPLETED: Payment intent has already been submitted');
      }

      if (intent.status === 'REQUIRES_AUTHORIZATION') {
        throw new Error('PAYMENT_REQUIRES_AUTHORIZATION: Payment authorization grant required before submission');
      }

      const senderWalletId = intent.sender_wallet_id;
      const recipientWalletId = intent.recipient_wallet_id;
      const amountMinor = BigInt(intent.amount_minor);
      const currency = intent.currency;

      // 2. Deterministic Lock Ordering (Sort Wallet IDs to avoid Deadlocks: A->B vs B->A)
      const sortedWalletIds = [senderWalletId, recipientWalletId].sort();
      const walletLocks = new Map<string, { available: bigint; ledgerAccountId: string }>();

      for (const wId of sortedWalletIds) {
        const wRes = await client.query(
          `SELECT w.id, w.available_balance_minor, la.id AS ledger_account_id
           FROM wallets w
           JOIN ledger_accounts la ON la.wallet_id = w.id
           WHERE w.id = $1 AND la.account_type = 'customer_cash'
           FOR UPDATE OF w`,
          [wId]
        );

        if (wRes.rows.length === 0) {
          throw new Error(`WALLET_NOT_FOUND: Wallet ${wId} or associated cash ledger account not found`);
        }

        walletLocks.set(wId, {
          available: BigInt(wRes.rows[0].available_balance_minor),
          ledgerAccountId: wRes.rows[0].ledger_account_id,
        });
      }

      // 3. Overspend Protection Check
      const senderInfo = walletLocks.get(senderWalletId)!;
      const recipientInfo = walletLocks.get(recipientWalletId)!;

      if (senderInfo.available < amountMinor) {
        await client.query(`UPDATE payment_intents SET status = 'FAILED' WHERE id = $1`, [paymentId]);
        await client.query('COMMIT');
        throw new Error(`INSUFFICIENT_FUNDS: Wallet ${senderWalletId} available balance ${senderInfo.available} < ${amountMinor}`);
      }

      // 4. Post Double-Entry Ledger Transaction
      const transactionId = `txn_${crypto.randomUUID()}`;

      await LedgerEngine.postTransaction({
        transactionId,
        walletId: senderWalletId,
        type: 'payment',
        status: 'completed',
        amountMinor,
        currency,
        description: `Payment from ${senderWalletId} to ${recipientWalletId}`,
        entries: [
          { ledgerAccountId: senderInfo.ledgerAccountId, amountMinor: -amountMinor, currency },
          { ledgerAccountId: recipientInfo.ledgerAccountId, amountMinor: amountMinor, currency },
        ],
        client,
      });

      // 5. Update payment intent status
      await client.query(
        `UPDATE payment_intents
         SET status = 'COMPLETED',
             transaction_id = $1,
             updated_at = NOW()
         WHERE id = $2`,
        [transactionId, paymentId]
      );

      // 6. Record Outbox Event for Webhooks / External Notifications
      await client.query(
        `INSERT INTO outbox_events (id, event_type, aggregate_type, aggregate_id, payload)
         VALUES ($1, 'payment.completed', 'payment', $2, $3)`,
        [
          `evt_${crypto.randomUUID()}`,
          paymentId,
          JSON.stringify({ paymentId, transactionId, senderWalletId, recipientWalletId, amountMinor: Number(amountMinor), currency }),
        ]
      );

      await client.query('COMMIT');

      return {
        paymentId,
        transactionId,
        status: 'COMPLETED',
        amountMinor: Number(amountMinor),
        currency,
        senderWalletId,
        recipientWalletId,
        createdAt: new Date().toISOString(),
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
