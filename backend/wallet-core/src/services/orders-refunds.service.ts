import crypto from 'crypto';
import { getDbPool } from '../db/client.js';
import { LedgerEngine } from '../ledger/engine.js';
import { PaymentEngine } from './payment.service.js';
import { ActorContext } from '../types/actor.js';

export interface CreateOrderItem {
  name: string;
  quantity: number;
  unitPriceMinor: number;
}

export interface CreateOrderParams {
  merchantAccountId: string;
  currency: string;
  items: CreateOrderItem[];
  subtotalMinor: number;
  taxMinor?: number;
  shippingMinor?: number;
}

export class OrderService {
  static async createOrder(actor: ActorContext, params: CreateOrderParams) {
    const pool = getDbPool();
    const orderId = `ord_${crypto.randomUUID()}`;
    const tax = params.taxMinor || 0;
    const shipping = params.shippingMinor || 0;
    const totalMinor = params.subtotalMinor + tax + shipping;

    await pool.query(
      `INSERT INTO orders (id, merchant_account_id, currency, subtotal_minor, tax_minor, shipping_minor, total_minor, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'CREATED')`,
      [orderId, params.merchantAccountId, params.currency, params.subtotalMinor, tax, shipping, totalMinor]
    );

    return { orderId, totalMinor, currency: params.currency, status: 'CREATED' };
  }

  static async captureOrder(actor: ActorContext, orderId: string, payerWalletId: string) {
    const pool = getDbPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const oRes = await client.query(
        `SELECT id, merchant_account_id, currency, total_minor, status FROM orders WHERE id = $1 FOR UPDATE`,
        [orderId]
      );
      if (oRes.rows.length === 0) throw new Error('ORDER_NOT_FOUND');
      const order = oRes.rows[0];
      if (order.status === 'CAPTURED') throw new Error('ORDER_ALREADY_CAPTURED');

      // IDOR / BOLA Check: Verify actor owns the payer wallet
      if (payerWalletId !== actor.walletId) {
        const wCheck = await client.query(`SELECT account_id FROM wallets WHERE id = $1`, [payerWalletId]);
        if (wCheck.rows.length === 0 || wCheck.rows[0].account_id !== actor.accountId) {
          throw new Error('FORBIDDEN_ORDER_CAPTURE: Actor is not authorized to capture order with this wallet');
        }
      }

      // Find merchant wallet
      const mwRes = await client.query(
        `SELECT id FROM wallets WHERE account_id = $1 AND currency = $2`,
        [order.merchant_account_id, order.currency]
      );
      if (mwRes.rows.length === 0) throw new Error('MERCHANT_WALLET_NOT_FOUND');
      const merchantWalletId = mwRes.rows[0].id;

      // Prepare & Submit Payment
      const paymentId = await PaymentEngine.preparePayment(actor, {
        senderWalletId: payerWalletId,
        recipientWalletId: merchantWalletId,
        amountMinor: BigInt(order.total_minor),
        currency: order.currency,
        note: `Order Capture ${orderId}`,
      });

      const paymentResult = await PaymentEngine.submitPayment(actor, paymentId);

      await client.query(
        `UPDATE orders SET status = 'CAPTURED', payment_intent_id = $1, updated_at = NOW() WHERE id = $2`,
        [paymentId, orderId]
      );

      await client.query('COMMIT');
      return { orderId, paymentId, status: 'CAPTURED', amountMinor: order.total_minor };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

export class RefundService {
  /**
   * Performs full or partial refund. Invariant: SUM(refunds) <= captured_amount.
   */
  static async refundPayment(actor: ActorContext, paymentId: string, amountMinor: number, reason?: string) {
    const pool = getDbPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const payRes = await client.query(
        `SELECT id, sender_wallet_id, recipient_wallet_id, amount_minor, currency, status, transaction_id
         FROM payment_intents WHERE id = $1 FOR UPDATE`,
        [paymentId]
      );

      if (payRes.rows.length === 0) throw new Error('PAYMENT_NOT_FOUND');
      const payment = payRes.rows[0];

      // IDOR / BOLA Check: Verify actor is either the recipient (merchant issuing refund) or sender of payment
      const isRecipient = payment.recipient_wallet_id === actor.walletId;
      const isSender = payment.sender_wallet_id === actor.walletId;

      if (!isRecipient && !isSender) {
        const wCheckRecipient = await client.query(`SELECT account_id FROM wallets WHERE id = $1`, [payment.recipient_wallet_id]);
        const wCheckSender = await client.query(`SELECT account_id FROM wallets WHERE id = $1`, [payment.sender_wallet_id]);
        const ownsRecipient = wCheckRecipient.rows.length > 0 && wCheckRecipient.rows[0].account_id === actor.accountId;
        const ownsSender = wCheckSender.rows.length > 0 && wCheckSender.rows[0].account_id === actor.accountId;

        if (!ownsRecipient && !ownsSender) {
          throw new Error('FORBIDDEN_REFUND: Actor is not authorized to issue refund for this payment');
        }
      }

      if (payment.status !== 'COMPLETED' && payment.status !== 'PARTIALLY_REFUNDED') {
        throw new Error('PAYMENT_NOT_ELIGIBLE_FOR_REFUND');
      }

      const capturedAmount = BigInt(payment.amount_minor);
      const refundAmount = BigInt(amountMinor);

      // Lock existing refunds to verify cumulative total under concurrency
      const refSumRes = await client.query(
        `SELECT COALESCE(SUM(amount_minor), 0) AS total_refunded FROM refunds WHERE payment_intent_id = $1`,
        [paymentId]
      );
      const totalRefundedSoFar = BigInt(refSumRes.rows[0].total_refunded);

      if (totalRefundedSoFar + refundAmount > capturedAmount) {
        throw new Error(`REFUND_EXCEEDS_CAPTURED_AMOUNT: Attempted total ${totalRefundedSoFar + refundAmount} > captured ${capturedAmount}`);
      }

      // Fetch cash ledger accounts
      const senderWRes = await client.query(
        `SELECT la.id AS ledger_account_id FROM wallets w JOIN ledger_accounts la ON la.wallet_id = w.id WHERE w.id = $1 AND la.account_type = 'customer_cash' FOR UPDATE`,
        [payment.sender_wallet_id]
      );
      const recipWRes = await client.query(
        `SELECT la.id AS ledger_account_id FROM wallets w JOIN ledger_accounts la ON la.wallet_id = w.id WHERE w.id = $1 AND la.account_type = 'customer_cash' FOR UPDATE`,
        [payment.recipient_wallet_id]
      );

      const buyerLedgerAccountId = senderWRes.rows[0].ledger_account_id;
      const merchantLedgerAccountId = recipWRes.rows[0].ledger_account_id;

      // Post Refund Double-Entry Ledger Transaction (Merchant debited, Buyer credited)
      const refundTxnId = `txn_${crypto.randomUUID()}`;
      await LedgerEngine.postTransaction({
        transactionId: refundTxnId,
        walletId: payment.recipient_wallet_id,
        type: 'refund',
        status: 'completed',
        amountMinor: refundAmount,
        currency: payment.currency,
        description: `Refund for payment ${paymentId}`,
        referenceId: paymentId,
        entries: [
          { ledgerAccountId: merchantLedgerAccountId, amountMinor: -refundAmount, currency: payment.currency },
          { ledgerAccountId: buyerLedgerAccountId, amountMinor: refundAmount, currency: payment.currency },
        ],
        client,
      });

      const refundId = `ref_${crypto.randomUUID()}`;
      await client.query(
        `INSERT INTO refunds (id, payment_intent_id, transaction_id, amount_minor, currency, reason, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'COMPLETED')`,
        [refundId, paymentId, refundTxnId, refundAmount.toString(), payment.currency, reason || null]
      );

      const newTotalRefunded = totalRefundedSoFar + refundAmount;
      if (newTotalRefunded === capturedAmount) {
        await client.query(`UPDATE payment_intents SET status = 'REFUNDED' WHERE id = $1`, [paymentId]);
      } else {
        await client.query(`UPDATE payment_intents SET status = 'PARTIALLY_REFUNDED' WHERE id = $1`, [paymentId]);
      }

      await client.query('COMMIT');
      return { refundId, paymentId, refundTxnId, amountMinor: Number(refundAmount), currency: payment.currency, status: 'COMPLETED' };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

export class ReversalService {
  /**
   * Reverses an entire transaction cleanly by creating compensating ledger entries.
   */
  static async reverseTransaction(actor: ActorContext, originalTransactionId: string, reason: string) {
    const pool = getDbPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const origTxRes = await client.query(
        `SELECT id, wallet_id, type, amount_minor, currency, status FROM transactions WHERE id = $1 FOR UPDATE`,
        [originalTransactionId]
      );
      if (origTxRes.rows.length === 0) throw new Error('TRANSACTION_NOT_FOUND');
      const origTx = origTxRes.rows[0];

      // IDOR / BOLA Check: Verify actor owns the transaction wallet
      if (origTx.wallet_id !== actor.walletId) {
        const wCheck = await client.query(`SELECT account_id FROM wallets WHERE id = $1`, [origTx.wallet_id]);
        if (wCheck.rows.length === 0 || wCheck.rows[0].account_id !== actor.accountId) {
          throw new Error('FORBIDDEN_REVERSAL: Actor is not authorized to reverse this transaction');
        }
      }

      if (origTx.status === 'reversed') throw new Error('TRANSACTION_ALREADY_REVERSED');

      // Fetch original ledger entries
      const entriesRes = await client.query(
        `SELECT ledger_account_id, amount_minor, currency FROM ledger_entries WHERE transaction_id = $1 ORDER BY entry_order ASC`,
        [originalTransactionId]
      );

      const reversalEntries = entriesRes.rows.map((e, idx) => ({
        ledgerAccountId: e.ledger_account_id,
        amountMinor: -BigInt(e.amount_minor), // Invert amount for reversal
        currency: e.currency,
        entryOrder: idx,
      }));

      const reversalTxnId = `txn_${crypto.randomUUID()}`;
      await LedgerEngine.postTransaction({
        transactionId: reversalTxnId,
        walletId: origTx.wallet_id,
        type: 'reversal',
        status: 'completed',
        amountMinor: BigInt(origTx.amount_minor),
        currency: origTx.currency,
        description: `Reversal of transaction ${originalTransactionId}: ${reason}`,
        referenceId: originalTransactionId,
        entries: reversalEntries,
        client,
      });

      await client.query(`UPDATE transactions SET status = 'reversed' WHERE id = $1`, [originalTransactionId]);

      const reversalId = `rev_${crypto.randomUUID()}`;
      await client.query(
        `INSERT INTO reversals (id, original_transaction_id, reversal_transaction_id, reason)
         VALUES ($1, $2, $3, $4)`,
        [reversalId, originalTransactionId, reversalTxnId, reason]
      );

      await client.query('COMMIT');
      return { reversalId, originalTransactionId, reversalTransactionId: reversalTxnId, status: 'REVERSED' };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
