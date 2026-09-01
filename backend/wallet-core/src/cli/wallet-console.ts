import readline from 'readline';
import http from 'http';
import { getConfig } from '../config.js';
import { getDbPool } from '../db/client.js';
import { LedgerEngine } from '../ledger/engine.js';
import { getDevActorContext } from '../types/actor.js';

export function parseMoneyString(amountStr: string, currency: string): number {
  const parsed = parseFloat(amountStr);
  if (isNaN(parsed) || parsed < 0) {
    throw new Error('Invalid monetary amount');
  }
  // Standard 2 decimal places conversion
  return Math.round(parsed * 100);
}

export function formatMoneyString(amountMinor: number, currency: string): string {
  const main = (amountMinor / 100).toFixed(2);
  return `$${main} ${currency}`;
}

async function makeApiRequest<T>(
  baseUrl: string,
  path: string,
  method: 'GET' | 'POST',
  body?: unknown,
  idempotencyKey?: string
): Promise<{ status: number; data: T }> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payloadStr = body ? JSON.stringify(body) : '';

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }

    const req = http.request(
      url,
      {
        method,
        headers,
      },
      (res) => {
        let responseData = '';
        res.on('data', (chunk) => {
          responseData += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = responseData ? JSON.parse(responseData) : {};
            resolve({ status: res.statusCode || 500, data: parsed as T });
          } catch {
            reject(new Error(`Failed to parse API response: ${responseData}`));
          }
        });
      }
    );

    req.on('error', reject);
    if (body) {
      req.write(payloadStr);
    }
    req.end();
  });
}

export async function runConsoleCLI() {
  const config = getConfig();

  // Strict Production Guard
  if (config.NODE_ENV === 'production' || !config.WALLET_DEV_ACTOR_ENABLED) {
    console.error('[ERROR] The interactive sandbox console is strictly prohibited in production mode.');
    process.exit(1);
  }

  const baseUrl = `http://${config.HOST}:${config.PORT}`;

  console.log('============================================================');
  console.log(' WALLET CORE — SANDBOX CONSOLE');
  console.log('============================================================\n');
  console.log(`API: ${baseUrl}`);
  console.log('Mode: SANDBOX');
  console.log('Type /help for available commands.\n');

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: 'wallet> ',
  });

  rl.prompt();

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) {
      rl.prompt();
      return;
    }

    const parts = trimmed.split(/\s+/);
    const cmd = parts[0].toLowerCase();

    try {
      if (cmd === '/help') {
        console.log('\nAvailable Sandbox Commands:');
        console.log('  /help                              Show command help');
        console.log('  /health                            Check API process & database readiness');
        console.log('  /wallets                           List accessible sandbox wallets');
        console.log('  /balance <walletId>                Get wallet balance');
        console.log('  /send <fromW> <toW> <amt> <curr>   Send payment via REST API');
        console.log('  /send-idem <key> <fromW> <toW> <amt> <curr> Send with custom Idempotency-Key');
        console.log('  /transactions <walletId>           List cursor-paginated transaction history');
        console.log('  /payment <paymentId>               Inspect payment status');
        console.log('  /refund <paymentId> <amt> [reason] Refund completed payment');
        console.log('  /fund-sandbox <walletId> <amt> <curr> Add sandbox funds via Double-Entry Ledger');
        console.log('  /exit                              Exit console\n');
      } else if (cmd === '/health') {
        const res = await makeApiRequest<{ status: string; database?: string }>(baseUrl, '/ready', 'GET');
        console.log(`Status: ${res.status} | Readiness: ${JSON.stringify(res.data)}`);
      } else if (cmd === '/wallets') {
        const res = await makeApiRequest<{ data: any[] }>(baseUrl, '/api/v1/wallets', 'GET');
        console.log('\nWallet ID                    Currency    Available Balance');
        console.log('------------------------------------------------------------');
        if (res.data?.data) {
          res.data.data.forEach((w) => {
            console.log(`${w.walletId.padEnd(28)} ${w.currency.padEnd(11)} ${formatMoneyString(w.availableBalanceMinor, w.currency)}`);
          });
        }
        console.log('');
      } else if (cmd === '/balance') {
        if (parts.length < 2) {
          console.log('Usage: /balance <walletId>');
        } else {
          const wId = parts[1];
          const res = await makeApiRequest<any>(baseUrl, `/api/v1/wallets/${wId}/balance`, 'GET');
          if (res.status === 200) {
            console.log(`\nWallet: ${res.data.walletId}`);
            console.log(`Available: ${formatMoneyString(res.data.availableBalanceMinor, res.data.currency)}`);
            console.log(`Pending:   ${formatMoneyString(res.data.pendingBalanceMinor, res.data.currency)}`);
            console.log(`Reserved:  ${formatMoneyString(res.data.reservedBalanceMinor, res.data.currency)}\n`);
          } else {
            console.log(`[ERROR] ${res.status}: ${JSON.stringify(res.data)}`);
          }
        }
      } else if (cmd === '/send' || cmd === '/send-idem') {
        let key = `cli_${Date.now()}_${Math.random()}`;
        let argOffset = 1;
        if (cmd === '/send-idem') {
          key = parts[1];
          argOffset = 2;
        }

        if (parts.length < argOffset + 4) {
          console.log('Usage: /send <fromWalletId> <toWalletId> <amount> <currency>');
        } else {
          const fromW = parts[argOffset];
          const toW = parts[argOffset + 1];
          const amountMinor = parseMoneyString(parts[argOffset + 2], parts[argOffset + 3]);
          const currency = parts[argOffset + 3].toUpperCase();

          const res = await makeApiRequest<any>(
            baseUrl,
            '/api/v1/payments',
            'POST',
            { recipientId: toW, amountMinor, currency, note: 'CLI Payment' },
            key
          );

          if (res.status === 200) {
            console.log('\n[OK] Payment Completed');
            console.log(`Payment ID:   ${res.data.paymentId}`);
            console.log(`Transaction:  ${res.data.transactionId}`);
            console.log(`Status:       ${res.data.status}`);
            console.log(`Amount:       ${formatMoneyString(res.data.amountMinor, res.data.currency)}\n`);
          } else {
            console.log(`\n[ERROR] ${res.status}: ${JSON.stringify(res.data)}\n`);
          }
        }
      } else if (cmd === '/transactions') {
        if (parts.length < 2) {
          console.log('Usage: /transactions <walletId>');
        } else {
          const res = await makeApiRequest<any>(baseUrl, '/api/v1/transactions', 'GET');
          console.log('\nTransaction ID               Type       Status     Amount');
          console.log('------------------------------------------------------------');
          if (res.data?.data) {
            res.data.data.forEach((t: any) => {
              console.log(`${t.id.padEnd(28)} ${t.type.padEnd(10)} ${t.status.padEnd(10)} ${formatMoneyString(t.amountMinor, t.currency)}`);
            });
          }
          console.log('');
        }
      } else if (cmd === '/refund') {
        if (parts.length < 3) {
          console.log('Usage: /refund <paymentId> <amount> [reason]');
        } else {
          const paymentId = parts[1];
          const amountMinor = parseMoneyString(parts[2], 'USD');
          const reason = parts.slice(3).join(' ') || 'CLI Refund';
          const key = `cli_ref_${Date.now()}`;

          const res = await makeApiRequest<any>(
            baseUrl,
            '/api/v1/refunds',
            'POST',
            { paymentId, amountMinor, reason },
            key
          );

          if (res.status === 200) {
            console.log('\n[OK] Refund Completed');
            console.log(`Refund ID:    ${res.data.refundId}`);
            console.log(`Payment ID:   ${res.data.paymentId}`);
            console.log(`Amount:       ${formatMoneyString(res.data.amountMinor, res.data.currency)}\n`);
          } else {
            console.log(`\n[ERROR] ${res.status}: ${JSON.stringify(res.data)}\n`);
          }
        }
      } else if (cmd === '/fund-sandbox') {
        if (parts.length < 4) {
          console.log('Usage: /fund-sandbox <walletId> <amount> <currency>');
        } else {
          const targetW = parts[1];
          const amountMinor = parseMoneyString(parts[2], parts[3]);
          const currency = parts[3].toUpperCase();

          // Fund via Double-Entry Ledger entries sourced from system clearing account
          const pool = getDbPool();
          const targetWRes = await pool.query(
            `SELECT la.id AS ledger_account_id FROM wallets w JOIN ledger_accounts la ON la.wallet_id = w.id WHERE w.id = $1 AND la.account_type = 'customer_cash'`,
            [targetW]
          );

          if (targetWRes.rows.length === 0) {
            console.log(`[ERROR] Wallet ${targetW} cash ledger account not found.`);
          } else {
            const targetLedgerAccountId = targetWRes.rows[0].ledger_account_id;
            const txnId = `txn_fund_${Date.now()}`;

            await LedgerEngine.postTransaction({
              transactionId: txnId,
              walletId: targetW,
              type: 'sandbox_funding',
              status: 'completed',
              amountMinor,
              currency,
              description: `Sandbox funding for ${targetW}`,
              entries: [
                { ledgerAccountId: 'la_system_clearing', amountMinor: -amountMinor, currency },
                { ledgerAccountId: targetLedgerAccountId, amountMinor, currency },
              ],
            });

            console.log(`\n[OK] Sandbox Funded via Double-Entry Ledger`);
            console.log(`Wallet ID:    ${targetW}`);
            console.log(`Funded:       ${formatMoneyString(amountMinor, currency)}`);
            console.log(`Transaction:  ${txnId}\n`);
          }
        }
      } else if (cmd === '/exit') {
        console.log('Exiting WALLET Sandbox Console. Goodbye!');
        process.exit(0);
      } else {
        console.log(`Unknown command: ${cmd}. Type /help for available commands.`);
      }
    } catch (err: any) {
      console.log(`[ERROR] Command failed: ${err.message}`);
    }

    rl.prompt();
  });
}

import { fileURLToPath } from 'url';
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runConsoleCLI();
}
