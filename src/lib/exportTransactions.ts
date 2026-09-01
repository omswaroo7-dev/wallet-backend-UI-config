import type { WalletTransaction } from '@/api/types';

const csvEscape = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
const htmlEscape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[char] || char));

export function exportTransactionsCsv(transactions: WalletTransaction[], filename = 'wallet-transactions.csv'): void {
  const headers = ['Created At', 'Type', 'Counterparty', 'Reference', 'Status', 'Amount Minor', 'Currency', 'Category'];
  const rows = transactions.map((tx) => [tx.createdAt, tx.type, tx.counterpartyDisplayName ?? '', tx.reference ?? tx.id, tx.status, tx.amountMinor, tx.currency, tx.category ?? '']);
  const csv = [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');
  downloadBlob(csv, 'text/csv;charset=utf-8', filename);
}

export function exportTransactionsHtml(transactions: WalletTransaction[], title = 'WALLET Transaction Report', filename = 'wallet-transactions.html'): void {
  const rows = transactions.map((tx) => `<tr><td>${htmlEscape(new Date(tx.createdAt).toLocaleString())}</td><td>${htmlEscape(tx.type)}</td><td>${htmlEscape(tx.counterpartyDisplayName || tx.merchantDescriptor || '')}</td><td>${htmlEscape(tx.status)}</td><td>${htmlEscape(tx.currency)}</td><td class="num">${htmlEscape(tx.amountMinor)}</td><td>${htmlEscape(tx.category || '')}</td></tr>`).join('');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${htmlEscape(title)}</title><style>body{font:14px/1.5 system-ui;background:#0b0b0c;color:#f3efe2;margin:0}main{max-width:1100px;margin:auto;padding:30px 18px}h1{color:#e0c16e}p{color:#aaa}table{width:100%;border-collapse:collapse;background:#121214}th,td{padding:10px;border-bottom:1px solid #29271f;text-align:left}th{color:#d8b75c}.num{text-align:right}@media(max-width:700px){table{font-size:11px}th,td{padding:7px}}</style></head><body><main><h1>${htmlEscape(title)}</h1><p>Generated from the authoritative transaction records currently loaded in WALLET. Different currencies are not combined. No PIN, password, OTP, token, API key or financial credential is exported.</p><table><thead><tr><th>Date</th><th>Type</th><th>Counterparty</th><th>Status</th><th>Currency</th><th>Amount minor</th><th>Category</th></tr></thead><tbody>${rows || '<tr><td colspan="7">No matching transactions.</td></tr>'}</tbody></table></main></body></html>`;
  downloadBlob(html, 'text/html;charset=utf-8', filename);
}

function downloadBlob(content: string, type: string, filename: string): void {
  const blob = new Blob([content], { type }); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.rel = 'noopener'; document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
}
