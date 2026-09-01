import type { WalletTransaction } from '@/api/types';

export interface StatementRow { row: number; date: string; amountMinor: number; currency: string; description: string; reference?: string; }
export interface ReconciliationResult { row: StatementRow; outcome: 'matched' | 'possible_match' | 'unmatched' | 'duplicate'; transactionIds: string[]; reason: string; }
const MAX_BYTES = 5 * 1024 * 1024; const MAX_ROWS = 10000;
function majorToMinor(amount: number, currency: string): number { let digits = 2; try { digits = new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2; } catch { digits = 2; } const minor = Math.round(amount * (10 ** digits)); if (!Number.isSafeInteger(minor)) throw new Error('Statement amount is outside the supported range.'); return minor; }

function parseCsvLine(line: string): string[] { const out: string[] = []; let value = ''; let quoted = false; for (let i=0;i<line.length;i+=1) { const ch=line[i]; if (ch==='"') { if (quoted && line[i+1]==='"') { value+='"'; i+=1; } else quoted=!quoted; } else if (ch===',' && !quoted) { out.push(value); value=''; } else value+=ch; } out.push(value); return out.map((cell) => cell.trim().slice(0,1000)); }
const headerIndex = (headers: string[], names: string[]) => headers.findIndex((header) => names.includes(header.toLowerCase().replace(/[ _-]+/g,'')));

export async function parseStatementCsv(file: File): Promise<StatementRow[]> {
  if (file.size <= 0 || file.size > MAX_BYTES) throw new Error('Statement CSV must be between 1 byte and 5 MB.');
  if (!['text/csv','text/plain','application/vnd.ms-excel'].includes(file.type) && !file.name.toLowerCase().endsWith('.csv')) throw new Error('Only CSV statements are supported.');
  const text = await file.text(); if (/\u0000/.test(text)) throw new Error('Statement contains unsupported binary data.');
  const lines = text.replace(/^\uFEFF/,'').split(/\r?\n/).filter((line) => line.trim()).slice(0, MAX_ROWS + 1); if (lines.length < 2) throw new Error('Statement CSV has no transaction rows.');
  const headers = parseCsvLine(lines[0]); const dateIdx=headerIndex(headers,['date','transactiondate','posteddate']); const amountIdx=headerIndex(headers,['amount','transactionamount','value']); const currencyIdx=headerIndex(headers,['currency','ccy']); const descriptionIdx=headerIndex(headers,['description','narration','merchant','details','remarks']); const referenceIdx=headerIndex(headers,['reference','transactionid','utr','rrn','ref']);
  if (dateIdx < 0 || amountIdx < 0 || currencyIdx < 0) throw new Error('CSV needs date, amount and currency columns.');
  return lines.slice(1).flatMap((line, index): StatementRow[] => {
    const cells = parseCsvLine(line);
    const amount = Number((cells[amountIdx] || '').replace(/[^0-9+-.]/g, ''));
    const dateRaw = cells[dateIdx] || '';
    const date = new Date(dateRaw);
    const currency = (cells[currencyIdx] || '').toUpperCase();
    if (!Number.isFinite(amount) || !Number.isFinite(date.getTime()) || !/^[A-Z]{3}$/.test(currency)) return [];
    const reference = referenceIdx >= 0 ? (cells[referenceIdx] || '').slice(0, 256) : '';
    return [{
      row: index + 2,
      date: date.toISOString(),
      amountMinor: majorToMinor(amount, currency),
      currency,
      description: (cells[descriptionIdx] || '').slice(0, 500),
      ...(reference ? { reference } : {}),
    }];
  });
}

export function reconcileStatement(rows: StatementRow[], walletId: string, transactions: WalletTransaction[]): ReconciliationResult[] {
  const walletTx = transactions.filter((tx) => tx.walletId === walletId);
  return rows.map((row) => { const exactRef = row.reference ? walletTx.filter((tx) => [tx.id,tx.reference,tx.recovery?.references.utr,tx.recovery?.references.rrn,tx.recovery?.references.arn].filter(Boolean).some((ref) => String(ref).toLowerCase() === row.reference?.toLowerCase())) : []; if (exactRef.length === 1) return { row, outcome:'matched', transactionIds:[exactRef[0].id], reason:'Reference identifier matched.' }; if (exactRef.length > 1) return { row, outcome:'duplicate', transactionIds:exactRef.map((tx) => tx.id), reason:'The same reference appears on multiple loaded WALLET transactions.' };
    const amountMatches = walletTx.filter((tx) => tx.currency === row.currency && Math.abs(Math.abs(tx.amountMinor)-Math.abs(row.amountMinor)) <= 1 && Math.abs(Date.parse(tx.createdAt)-Date.parse(row.date)) <= 3*86400000); if (amountMatches.length === 1) return { row, outcome:'possible_match', transactionIds:[amountMatches[0].id], reason:'Amount, currency and date are close; no authoritative reference match exists.' }; if (amountMatches.length > 1) return { row, outcome:'duplicate', transactionIds:amountMatches.map((tx) => tx.id), reason:'Multiple WALLET transactions could match this statement row.' }; return { row, outcome:'unmatched', transactionIds:[], reason:'No loaded WALLET transaction matches this statement row.' }; });
}
