import type { WalletTransaction } from '../api/types.ts';
import type { TransactionIntelligence } from '../guardian/types.ts';
import { aggregateCategorySpending, periodLabel, transactionInPeriod } from '../features/spending/categorySpending.ts';
import { currentCalendarPeriod, periodFromKey, periodKey, previousCalendarPeriod, selectArchivePrompt, type CalendarPeriod } from './monthlyDate.ts';
import { isOutgoingTransaction } from '../lib/transactionPresentation.ts';
import { desktopBridge } from '../platform/desktopBridge.ts';

const STATE_KEY = 'wallet.ui.monthly-archive-state.v1';
const ARCHIVES_KEY = 'wallet.ui.monthly-archives.v1';

export interface ArchiveState { lastSeenPeriod?: string; pendingPeriod?: string; decisions: Record<string, 'created' | 'dismissed'>; snoozeUntil?: Record<string, string>; }
export interface ArchiveMetadata { period: string; label: string; createdAt: string; filename: string; }

export { periodLabel };
export { periodKey, periodFromKey, previousCalendarPeriod } from './monthlyDate.ts';

export function loadArchiveState(): ArchiveState {
  try { const parsed = JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); return { lastSeenPeriod: typeof parsed.lastSeenPeriod === 'string' ? parsed.lastSeenPeriod : undefined, pendingPeriod: typeof parsed.pendingPeriod === 'string' ? parsed.pendingPeriod : undefined, decisions: parsed.decisions && typeof parsed.decisions === 'object' ? parsed.decisions : {}, snoozeUntil: parsed.snoozeUntil && typeof parsed.snoozeUntil === 'object' ? parsed.snoozeUntil : {} }; }
  catch { return { decisions: {}, snoozeUntil: {} }; }
}
export function saveArchiveState(state: ArchiveState): void { localStorage.setItem(STATE_KEY, JSON.stringify(state)); }
export function listArchiveMetadata(): ArchiveMetadata[] { try { const value = JSON.parse(localStorage.getItem(ARCHIVES_KEY) || '[]'); return Array.isArray(value) ? value.filter((item) => item && typeof item.period === 'string' && typeof item.filename === 'string') : []; } catch { return []; } }
function saveArchiveMetadata(item: ArchiveMetadata): void { const next = [item, ...listArchiveMetadata().filter((existing) => existing.period !== item.period)].slice(0, 120); localStorage.setItem(ARCHIVES_KEY, JSON.stringify(next)); }

export function detectArchivePrompt(now = new Date(), state = loadArchiveState()): { period: CalendarPeriod; missedTransition: boolean } | null {
  const decision = selectArchivePrompt(now, state);
  if (decision?.pendingPeriod && state.pendingPeriod !== decision.pendingPeriod) { state.pendingPeriod = decision.pendingPeriod; saveArchiveState(state); }
  return decision ? { period: decision.period, missedTransition: decision.missedTransition } : null;
}

export function markPeriodObserved(now = new Date()): void { const state = loadArchiveState(); state.lastSeenPeriod = periodKey(currentCalendarPeriod(now)); saveArchiveState(state); }
export function dismissArchive(period: CalendarPeriod): void { const state = loadArchiveState(); const key = periodKey(period); state.decisions[key] = 'dismissed'; if (state.pendingPeriod === key) delete state.pendingPeriod; delete state.snoozeUntil?.[key]; saveArchiveState(state); }
export function snoozeArchive(period: CalendarPeriod, hours = 24): void { const state = loadArchiveState(); state.snoozeUntil ||= {}; state.snoozeUntil[periodKey(period)] = new Date(Date.now() + hours * 3_600_000).toISOString(); saveArchiveState(state); }

const HTML_ESCAPE: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function escapeHtml(value: unknown): string { return String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPE[char] ?? char); }
function money(amountMinor: number, currency: string): string { let digits = 2; try { digits = new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2; } catch {} const major = amountMinor / (10 ** digits); try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: digits }).format(major); } catch { return `${currency} ${major.toLocaleString()}`; } }

export function generateMonthlyArchiveHtml(transactions: WalletTransaction[], intelligence: Record<string, TransactionIntelligence>, period: CalendarPeriod): string {
  const periodTransactions = transactions.filter((tx) => tx.status === 'completed' && transactionInPeriod(tx, period));
  const outgoing = periodTransactions.filter(isOutgoingTransaction);
  const totals = new Map<string, number>();
  const categories = new Map<string, Map<string, number>>();
  for (const tx of outgoing) {
    totals.set(tx.currency, (totals.get(tx.currency) || 0) + Math.abs(tx.amountMinor));
    const intel = intelligence[tx.id];
    const category = intel?.walletId === tx.walletId ? intel.merchant.primaryCategory : (tx.category || 'Uncategorized');
    let byCurrency = categories.get(category); if (!byCurrency) { byCurrency = new Map(); categories.set(category, byCurrency); }
    byCurrency.set(tx.currency, (byCurrency.get(tx.currency) || 0) + Math.abs(tx.amountMinor));
  }
  const aiGroups = aggregateCategorySpending(transactions, intelligence, period, ['AI & Cloud', 'Cloud Infrastructure']);
  const rows = [...outgoing].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).map((tx) => {
    const intel = intelligence[tx.id];
    const merchant = intel?.walletId === tx.walletId ? intel.merchant.canonicalName : (tx.counterpartyDisplayName || tx.merchantDescriptor || tx.description || 'Transaction');
    const category = intel?.walletId === tx.walletId ? intel.merchant.primaryCategory : (tx.category || 'Uncategorized');
    return `<tr><td>${escapeHtml(new Date(tx.createdAt).toLocaleDateString())}</td><td>${escapeHtml(merchant)}</td><td>${escapeHtml(category)}</td><td>${escapeHtml(tx.status)}</td><td class="money">${escapeHtml(money(Math.abs(tx.amountMinor), tx.currency))}</td></tr>`;
  }).join('');
  const categoryRows = [...categories.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([category, byCurrency]) => `<tr><td>${escapeHtml(category)}</td><td>${[...byCurrency.entries()].map(([currency, amount]) => escapeHtml(money(amount, currency))).join(' + ')}</td></tr>`).join('');
  const aiSections = aiGroups.map((group) => `<section class="panel"><h3>${escapeHtml(group.currency)} AI & Cloud</h3><p class="big">${escapeHtml(money(group.totalMinor, group.currency))}</p>${group.companies.map((company) => `<div class="bar-row"><div><strong>${escapeHtml(company.canonicalName)}</strong><span>${escapeHtml(money(company.amountMinor, group.currency))} · ${company.percentage.toFixed(1)}% · ${company.transactionCount} tx</span></div><i><b style="width:${Math.max(2, Math.min(100, company.percentage))}%"></b></i></div>`).join('')}</section>`).join('');
  const totalSummary = [...totals.entries()].map(([currency, amount]) => money(amount, currency)).join(' + ') || 'No completed outgoing spending';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WALLET Monthly Archive · ${escapeHtml(periodLabel(period))}</title><style>body{margin:0;background:#0a0a0b;color:#f5f2e8;font:15px/1.55 system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:1040px;margin:auto;padding:42px 22px 70px}header{border-bottom:1px solid #3b3422;padding-bottom:24px;margin-bottom:24px}h1{font-size:34px;margin:.2rem 0}h2{margin-top:36px}small,.muted{color:#aaa496}.summary{font-size:24px;color:#e5c675}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:14px}.panel{background:#121214;border:1px solid #2c2922;border-radius:16px;padding:18px}.big{font-size:24px;font-weight:750;margin:.4rem 0 1rem}table{width:100%;border-collapse:collapse;background:#101012;border:1px solid #2c2922;border-radius:14px;overflow:hidden}th,td{text-align:left;padding:12px;border-bottom:1px solid #25231e}th{color:#c9ad68;font-size:12px;text-transform:uppercase}.money{text-align:right;white-space:nowrap}.bar-row{margin:14px 0}.bar-row div{display:flex;justify-content:space-between;gap:12px}.bar-row span{color:#aaa496;font-size:12px}.bar-row i{display:block;height:8px;background:#25231e;border-radius:99px;margin-top:7px;overflow:hidden}.bar-row b{display:block;height:100%;background:#d9b75d;border-radius:99px}footer{margin-top:32px;color:#8c887e;font-size:12px}@media(max-width:650px){main{padding:24px 14px}h1{font-size:28px}.bar-row div{display:block}table{font-size:12px}th,td{padding:9px}}</style></head><body><main><header><small>WALLET MONTHLY ARCHIVE</small><h1>${escapeHtml(periodLabel(period))}</h1><p class="muted">Offline snapshot generated only after user consent. Amounts in different currencies are intentionally not combined.</p><div class="summary">${escapeHtml(totalSummary)}</div></header><h2>Categories</h2><table><thead><tr><th>Category</th><th>Spending</th></tr></thead><tbody>${categoryRows || '<tr><td colspan="2">No categorized outgoing spending.</td></tr>'}</tbody></table><h2>AI & Cloud</h2><div class="grid">${aiSections || '<section class="panel"><p>No analyzed AI & Cloud spending for this month.</p></section>'}</div><h2>Transactions</h2><table><thead><tr><th>Date</th><th>Merchant</th><th>Category</th><th>Status</th><th class="money">Amount</th></tr></thead><tbody>${rows || '<tr><td colspan="5">No completed outgoing transactions.</td></tr>'}</tbody></table><footer>This archive contains financial information. It contains no WALLET PIN, password, OTP, authorization token, API key, Guardian runtime token, or financial credential fields.</footer></main></body></html>`;
}

export async function saveMonthlyArchive(transactions: WalletTransaction[], intelligence: Record<string, TransactionIntelligence>, period: CalendarPeriod): Promise<{ saved: boolean; filename?: string }> {
  const html = generateMonthlyArchiveHtml(transactions, intelligence, period);
  const filename = `WALLET-Archive-${periodKey(period)}.html`;
  const desktop = desktopBridge();
  if (desktop) {
    const result = await desktop.archive.saveHtml(filename, html);
    if (result.saved) { const state = loadArchiveState(); { const key = periodKey(period); state.decisions[key] = 'created'; if (state.pendingPeriod === key) delete state.pendingPeriod; delete state.snoozeUntil?.[key]; saveArchiveState(state); } saveArchiveMetadata({ period: periodKey(period), label: periodLabel(period), createdAt: new Date().toISOString(), filename: result.filename || filename }); }
    return result;
  }
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' }); const url = URL.createObjectURL(blob);
  try { const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.rel = 'noopener'; anchor.click(); }
  finally { window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
  const state = loadArchiveState(); { const key = periodKey(period); state.decisions[key] = 'created'; if (state.pendingPeriod === key) delete state.pendingPeriod; delete state.snoozeUntil?.[key]; saveArchiveState(state); } saveArchiveMetadata({ period: periodKey(period), label: periodLabel(period), createdAt: new Date().toISOString(), filename });
  return { saved: true, filename };
}
