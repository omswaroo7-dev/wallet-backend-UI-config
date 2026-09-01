import { CURRENCY_CODES, formatCurrency, parseCurrencyName } from '@/lib/currencyEngine.js';
import { fetchReferenceRate } from '@/lib/fxClient.js';
import { compactNumber, detectInflationCountry, detectMarketSymbols, fetchInflation, fetchMarketOverview, fetchMarketQuote, fetchMarketQuotes } from '@/lib/marketClient.js';
import { formatMinorForDisplay, minorToMajor } from '@/lib/money';
import { deriveAttentionItems, detectDuplicateRisk, elapsedLabel, translateFailure } from '@/recovery/recoveryEngine';
import type { Mandate } from '@/api/recovery.types';
import type { AiMessage, FxState } from '@/stores/uiStore';
import type { ResourceState } from '@/stores/serverStore';
import type { Goal, WalletSummary, WalletTransaction } from '@/api/types';

export interface WalletAiContext {
  displayCurrency: string;
  fx: FxState;
  demoMode: boolean;
  wallet: ResourceState<WalletSummary>;
  transactions: ResourceState<WalletTransaction[]>;
  goals: ResourceState<Goal[]>;
  mandates?: Mandate[];
}

const now = () => new Date().toISOString();
const assistant = (content: string, extras: Partial<AiMessage> = {}): AiMessage => ({
  id: `ai_${crypto.randomUUID()}`,
  role: 'assistant',
  content,
  createdAt: now(),
  kind: extras.kind ?? 'analysis',
  cards: extras.cards ?? [],
  sources: extras.sources ?? [],
  disclaimer: extras.disclaimer ?? '',
  market: extras.market,
});

function unavailablePersonal(): AiMessage {
  return assistant('I cannot analyze your personal WALLET finances because authoritative wallet data is not available. I will not substitute a local balance, transaction history, Goal Vault value, or authentication state.', {
    kind: 'unavailable',
    disclaimer: 'Connect to WALLET servers and sign in to load personal financial data.',
  });
}

function parseAmount(prompt: string): number {
  const match = prompt.replaceAll(',', '').match(/(?:[$₹€£¥]\s*)?(\d+(?:\.\d+)?)/);
  return match ? Math.max(0, Number(match[1])) : 1;
}

function findPair(prompt: string, selected: string): { from: string; to: string } {
  const upper = prompt.toUpperCase();
  const explicit = CURRENCY_CODES.filter((code) => new RegExp(`\\b${code}\\b`).test(upper)).slice(0, 2);
  const from = explicit[0] ?? parseCurrencyName(prompt, 'USD');
  const to = explicit[1] ?? (selected === from ? 'INR' : selected);
  return { from, to };
}

async function fxAnswer(prompt: string, context: WalletAiContext): Promise<AiMessage> {
  const { from, to } = findPair(prompt, context.displayCurrency);
  const amount = parseAmount(prompt);
  const payload = await fetchReferenceRate(from, to);
  const converted = amount * payload.rate;
  return assistant(`${formatCurrency(amount, from)} is approximately ${formatCurrency(converted, to)} using the latest available reference rate.`, {
    kind: 'fx',
    cards: [
      { label: 'Converted', value: formatCurrency(converted, to), tone: 'positive' },
      { label: 'Reference rate', value: `1 ${from} = ${payload.rate.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${to}` },
      { label: 'Rate date', value: payload.date || 'Latest available' },
      { label: 'WALLET fee', value: 'No executable quote' },
    ],
    sources: [{ label: payload.source, detail: payload.cached ? 'Cached reference data' : 'Latest available reference data' }],
    disclaimer: 'Reference FX only. WALLET does not execute currency trades or guarantee settlement rates.',
  });
}

async function marketAnswer(prompt: string): Promise<AiMessage> {
  const lower=prompt.toLowerCase(); const symbols=detectMarketSymbols(prompt);
  if(!symbols.length && (lower.includes('stock market')||lower.includes('market today')||lower.includes('market check'))) {
    const overview=await fetchMarketOverview();
    return assistant('Here is the latest available public market snapshot. These values may be delayed and are not WALLET account data.',{kind:'market',cards:overview.map((item)=>({label:item.symbol,value:`${compactNumber(item.price,item.currency)} · ${item.dayChangePercent>=0?'+':''}${item.dayChangePercent.toFixed(2)}%`,tone:item.dayChangePercent>=0?'positive':'negative',sparkline:item.points.map((point:{value:number})=>point.value)})),market:{mode:'comparison',quotes:overview},sources:[{label:'Yahoo Finance',detail:'Public market snapshot'}],disclaimer:'Informational market data only. Not investment advice or an executable quote.'});
  }
  if(symbols.length>1){ const quotes=await fetchMarketQuotes(symbols); return assistant(`Here is the latest available comparison for ${quotes.map((q)=>q.symbol).join(', ')}.`,{kind:'market',market:{mode:'comparison',quotes},sources:[{label:'Yahoo Finance',detail:'Public market data'}],disclaimer:'Informational market data only. Values may be delayed and are not an executable quote.'}); }
  const quote=await fetchMarketQuote(symbols[0]||'AAPL'); const history=/\b(week|history|chart|graph)\b/i.test(prompt);
  return assistant(`${quote.name} (${quote.symbol}) is ${compactNumber(quote.price,quote.currency)}, ${quote.dayChangePercent>=0?'up':'down'} ${Math.abs(quote.dayChangePercent).toFixed(2)}% versus the previous close.`,{kind:'market',market:{mode:history?'history':'quote',quotes:[quote]},sources:[{label:quote.source||'Yahoo Finance',detail:'Public market data'}],disclaimer:'Informational market data only. Values may be delayed and are not investment advice or an executable quote.'});
}

async function inflationAnswer(prompt: string): Promise<AiMessage> {
  const data = await fetchInflation(detectInflationCountry(prompt));
  return assistant(`${data.country}'s latest available World Bank annual CPI inflation value is ${data.value.toFixed(2)}% for ${data.year}. Inflation can reduce purchasing power and increase the future cost of planned expenses, but I will not infer changes to your personal WALLET unless authoritative wallet data is loaded.`, {
    kind: 'macro',
    cards: [{ label: 'Annual CPI inflation', value: `${data.value.toFixed(2)}%` }, { label: 'Release year', value: data.year }],
    sources: [{ label: data.source, detail: data.country }],
    disclaimer: 'Official periodic macroeconomic data, not a real-time market reading.',
  });
}

function personalHealth(context: WalletAiContext): AiMessage {
  if (!context.wallet.data || !context.transactions.data) return unavailablePersonal();
  const wallet = context.wallet.data;
  const txs = context.transactions.data;
  const completedOutflow = txs.filter((tx) => tx.status === 'completed' && ['payment_sent', 'withdrawal'].includes(tx.type)).reduce((sum, tx) => tx.currency === wallet.currency ? sum + Math.abs(tx.amountMinor) : sum, 0);
  const pending = Math.abs(wallet.pendingBalanceMinor);
  const available = wallet.availableBalanceMinor;
  const score = Math.max(0, Math.min(100, Math.round(70 + (available > pending ? 15 : -15) - Math.min(20, completedOutflow > 0 && available >= 0 ? completedOutflow / Math.max(1, available) * 10 : 0))));
  return assistant(`Based only on the authoritative WALLET data currently loaded, the read-only liquidity signal is ${score}/100. Available balance is ${formatMinorForDisplay(available, wallet.currency, context.displayCurrency, context.fx.rates)} and pending balance is ${formatMinorForDisplay(wallet.pendingBalanceMinor, wallet.currency, context.displayCurrency, context.fx.rates)}. This score is a UI analysis signal, not a ledger value or financial recommendation.`, {
    kind: 'portfolio',
    cards: [
      { label: 'Read-only health signal', value: `${score}/100`, tone: score >= 70 ? 'positive' : 'warning' },
      { label: 'Available', value: formatMinorForDisplay(available, wallet.currency, context.displayCurrency, context.fx.rates) },
      { label: 'Pending', value: formatMinorForDisplay(wallet.pendingBalanceMinor, wallet.currency, context.displayCurrency, context.fx.rates) },
    ],
    disclaimer: context.demoMode ? 'DEMO / PREVIEW data. Not genuine money.' : 'Personal values are rendered from validated backend DTOs only.',
  });
}

function formatNative(amountMinor: number, currency: string): string {
  const major = minorToMajor(Math.abs(amountMinor), currency);
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(major); } catch { return `${currency} ${major.toLocaleString()}`; }
}

function promptMoneyFilter(prompt: string): { amountMinor: number; currency: string } | null {
  const symbolCurrency = prompt.includes('₹') ? 'INR' : prompt.includes('$') ? 'USD' : prompt.includes('€') ? 'EUR' : prompt.includes('£') ? 'GBP' : prompt.includes('¥') ? 'JPY' : null;
  const code = CURRENCY_CODES.find((item) => new RegExp(`\\b${item}\\b`, 'i').test(prompt)) || symbolCurrency;
  const amount = parseAmount(prompt);
  if (!code || !Number.isFinite(amount) || amount <= 0) return null;
  let digits = 2; try { digits = new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2; } catch { digits = 2; }
  const amountMinor = Math.round(amount * (10 ** digits));
  return Number.isSafeInteger(amountMinor) ? { amountMinor, currency: code } : null;
}

function recoveryAnswer(prompt: string, context: WalletAiContext): AiMessage | null {
  if (!context.transactions.data) return unavailablePersonal();
  const txs = context.transactions.data;
  const text = prompt.toLowerCase();
  if (/\b(refund|refunds)\b/.test(text) && /\b(pending|where|still|status|coming)\b/.test(text)) {
    const pending = txs.filter((tx) => tx.refund && tx.refund.status !== 'received' && tx.refund.status !== 'not_requested');
    if (!pending.length) return assistant('No pending refunds are present in the authoritative transaction data currently loaded.', { kind: 'wallet', sources: [{ label: 'WALLET', detail: 'Loaded refund states' }] });
    return assistant(`${pending.length} refund${pending.length === 1 ? ' is' : 's are'} still awaiting authoritative credit/finality.`, { kind: 'wallet', cards: pending.slice(0, 6).map((tx) => ({ label: tx.counterpartyDisplayName || tx.description || tx.id, value: `${formatNative(tx.refund?.amountMinor || 0, tx.refund?.currency || tx.currency)} · ${tx.refund?.status.replaceAll('_', ' ')}` })), sources: [{ label: 'WALLET', detail: 'Authoritative refund states only' }], disclaimer: 'Local reconciliation evidence never changes server refund status.' });
  }
  if (/\b(attention|need attention|unresolved)\b/.test(text) && /\b(payment|payments|which|what)\b/.test(text)) {
    const items = deriveAttentionItems(txs);
    if (!items.length) return assistant('No loaded payments currently require attention based on authoritative status, reviews, refunds, or dispute deadlines.', { kind: 'wallet', sources: [{ label: 'WALLET', detail: 'Loaded transaction states' }] });
    return assistant(`${items.length} loaded item${items.length === 1 ? '' : 's'} need attention.`, { kind: 'wallet', cards: items.slice(0, 6).map((item) => ({ label: item.title, value: item.detail, tone: item.severity === 'critical' ? 'negative' : 'warning' })), sources: [{ label: 'WALLET', detail: 'Authoritative states plus deterministic presentation rules' }] });
  }
  if (/\b(duplicate|twice|again)\b/.test(text) && /\b(pay|payment|paid|send|sent)\b/.test(text)) {
    const risks = txs.filter((tx) => tx.type === 'payment_sent').map((tx) => ({ tx, risk: detectDuplicateRisk(tx, txs) })).filter((entry) => entry.risk.possible);
    if (!risks.length) return assistant('I did not find a possible near-duplicate among the loaded payments using same-wallet recipient, amount, currency, and short-time checks.', { kind: 'wallet', disclaimer: 'This is a deterministic warning check, not a fraud decision.' });
    return assistant(`I found ${risks.length} possible near-duplicate payment${risks.length === 1 ? '' : 's'} in the loaded history. Review them before retrying anything.`, { kind: 'wallet', cards: risks.slice(0, 6).map(({ tx, risk }) => ({ label: tx.counterpartyDisplayName || tx.description || tx.id, value: `${formatNative(tx.amountMinor, tx.currency)} · ${risk.minutesApart ?? 0} min apart`, tone: 'warning' })), disclaimer: 'Possible duplicate does not mean fraud or settlement duplication.' });
  }
  if (/\b(next|upcoming|when)\b/.test(text) && /\b(autopay|mandate|debit)\b/.test(text)) {
    const nextRecord = (context.mandates || []).flatMap((item) => item.nextDebitAt && Date.parse(item.nextDebitAt) >= Date.now() ? [{ item, nextDebitAt: item.nextDebitAt }] : []).sort((a, b) => Date.parse(a.nextDebitAt) - Date.parse(b.nextDebitAt))[0];
    if (!nextRecord) return assistant('No upcoming authoritative mandate debit is currently loaded. I will not infer a debit date from subscription patterns alone.', { kind: 'wallet', disclaimer: 'Pre-debit dates require authoritative mandate schedule data.' });
    const next = nextRecord.item; const amount = next.amountMinor ?? next.limitMinor; const amountText = amount !== undefined && next.currency ? ` Amount/limit: ${formatNative(amount, next.currency)}.` : '';
    return assistant(`${next.merchantName}'s next authoritative mandate debit is scheduled for ${new Date(nextRecord.nextDebitAt).toLocaleString()}.${amountText}`, { kind: 'wallet', cards: [{ label: 'Mandate', value: next.merchantName }, { label: 'Next debit', value: new Date(nextRecord.nextDebitAt).toLocaleString() }, { label: 'Mandate status', value: next.mandateStatus.replaceAll('_', ' ') }], sources: [{ label: 'WALLET', detail: 'Authoritative mandate schedule' }] });
  }
  if (/\b(explain|why)\b/.test(text) && /\b(error|failed|failure)\b/.test(text)) {
    const failed = txs.filter((tx) => (tx.recovery?.status || tx.status) === 'failed').sort((a, b) => Date.parse(b.recovery?.updatedAt || b.createdAt) - Date.parse(a.recovery?.updatedAt || a.createdAt))[0];
    if (!failed) return assistant('No failed transaction with an authoritative failure state is currently loaded.', { kind: 'wallet' });
    return assistant(`${translateFailure(failed.recovery?.failureCode, failed.recovery?.failureReason)} The technical code is ${failed.recovery?.failureCode || 'not supplied'}.`, { kind: 'wallet', cards: [{ label: failed.counterpartyDisplayName || failed.description || failed.id, value: `${formatNative(failed.amountMinor, failed.currency)} · failed` }], sources: [{ label: 'WALLET', detail: 'Trusted failure state' }], disclaimer: 'I do not invent a payment-network reason when the backend did not provide one.' });
  }
  if (/\b(where is|status of|what happened to)\b/.test(text) && /\b(payment|paid|sent|money)\b/.test(text)) {
    const money = promptMoneyFilter(prompt);
    const unresolved = txs.filter((tx) => !['completed', 'failed', 'cancelled', 'reversed', 'refunded'].includes(tx.recovery?.status || tx.status)).filter((tx) => !money || (tx.currency === money.currency && Math.abs(Math.abs(tx.amountMinor) - money.amountMinor) <= 1)).sort((a, b) => Date.parse(b.recovery?.updatedAt || b.createdAt) - Date.parse(a.recovery?.updatedAt || a.createdAt));
    const tx = unresolved[0];
    if (!tx) return assistant(money ? `No unresolved ${money.currency} payment matching that amount is present in the authoritative transaction data currently loaded.` : 'No unresolved payment is present in the authoritative transaction data currently loaded.', { kind: 'wallet' });
    const status = tx.recovery?.status || tx.status;
    return assistant(`${formatNative(tx.amountMinor, tx.currency)} to ${tx.counterpartyDisplayName || tx.description || 'the recipient'} is ${status.replaceAll('_', ' ')}. It has been in the loaded transaction timeline for ${elapsedLabel(tx.createdAt)}.${tx.recovery?.nextExpectedState ? ` Next expected state: ${tx.recovery.nextExpectedState}.` : ' The backend did not supply a next state.'}`, { kind: 'wallet', cards: [{ label: 'Status', value: status.replaceAll('_', ' '), tone: 'warning' }, { label: 'Last authoritative update', value: tx.recovery?.updatedAt ? new Date(tx.recovery.updatedAt).toLocaleString() : 'Not supplied' }, { label: 'Reference', value: tx.recovery?.references.utr || tx.recovery?.references.rrn || tx.reference || tx.id }], sources: [{ label: 'WALLET', detail: 'Authoritative transaction state' }], disclaimer: 'Guardian does not decide settlement or refund completion.' });
  }
  if (/\b(prepare|export|collect)\b/.test(text) && /\b(evidence|case package|case pack)\b/.test(text)) {
    return assistant('I can help you prepare evidence without uploading it. Open the relevant transaction in Activity, add only the receipts/screenshots/notes you choose to the local Evidence Vault, then use “Export Case Package”. WALLET will not include PINs, passwords, OTPs, access tokens, or attachment file contents in the generated HTML index.', { kind: 'action', disclaimer: 'Evidence stays local until you explicitly submit files through a trusted support/evidence flow.' });
  }
  return null;
}

function savingsAnswer(context: WalletAiContext): AiMessage {
  if (!context.goals.data) return unavailablePersonal();
  if (context.goals.data.length === 0) return assistant('The WALLET backend returned no Goal Vaults to analyze.', { kind: 'savings' });
  const cards = context.goals.data.slice(0, 6).map((goal) => {
    const remaining = Math.max(0, goal.targetAmountMinor - goal.savedAmountMinor);
    return { label: goal.name, value: `${formatMinorForDisplay(remaining, goal.currency, context.displayCurrency, context.fx.rates)} remaining` };
  });
  return assistant('I can show remaining amounts from the Goal Vault data supplied by the backend. WALLET AI will not create contributions or schedule transfers locally.', {
    kind: 'savings', cards, disclaimer: context.demoMode ? 'DEMO / PREVIEW data only.' : 'Goal funding actions require future backend support.',
  });
}

export async function generateWalletAiResponse(prompt: string, context: WalletAiContext): Promise<AiMessage> {
  const text = prompt.trim().toLowerCase();
  try {
    if (/\b(convert|exchange|fx|currency|dollar|rupee|euro|pound|yen|dirham)\b/.test(text)) return await fxAnswer(prompt, context);
    if (/\b(stock|market|nasdaq|dow|s&p|bitcoin|ethereum|gold|silver|oil|aapl|tsla|nvda|microsoft|apple)\b/.test(text)) return await marketAnswer(prompt);
    if (/\b(inflation|cpi|purchasing power)\b/.test(text)) return await inflationAnswer(prompt);
    const recovery = recoveryAnswer(prompt, context);
    if (recovery) return recovery;
    if (/\b(portfolio|health|safety|balance|spending|budget|wallet)\b/.test(text)) return personalHealth(context);
    if (/\b(save|saving|savings|goal|vault|optimize)\b/.test(text)) return savingsAnswer(context);
    return assistant('Wallet AI can answer public market, FX and inflation questions, or analyze your WALLET only when authoritative server data is loaded. Try “Convert 500 USD to INR”, “Check stock market”, “Portfolio health check”, or “Optimize savings”.', {
      kind: 'general', disclaimer: 'No payment execution, authentication, or ledger authority exists in Wallet AI.',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Data provider unavailable';
    return assistant(`I could not complete that request: ${message}. I did not substitute a made-up financial value.`, { kind: 'error', disclaimer: 'Public reference-data requests depend on external provider availability.' });
  }
}
