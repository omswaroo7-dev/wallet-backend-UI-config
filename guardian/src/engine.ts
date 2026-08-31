import { GuardianDatabase } from './database.ts';
import { classifyMerchant } from './classifier.ts';
import { displayMerchant, normalizeMerchantDescriptor } from './normalize.ts';
import { researchMerchant } from './research.ts';
import { detectDuplicate, detectSubscription, detectUnusual } from './signals.ts';
import type {
  GuardianAiAnswer, GuardianMonitorSummary, GuardianTransactionInput, MerchantIntelligence,
  MoneyMapCategory, TransactionIntelligence,
} from './types.ts';

function descriptorFor(input: GuardianTransactionInput): string {
  return input.merchantDescriptor || input.counterpartyDisplayName || input.description || input.reference || 'UNKNOWN';
}

function purposeFor(merchant: MerchantIntelligence): string {
  switch (merchant.primaryCategory) {
    case 'AI & Cloud': return 'Likely AI software or cloud service';
    case 'Cloud Infrastructure': return 'Likely cloud infrastructure or hosting service';
    case 'Developer Tools': return 'Likely developer software or technical service';
    case 'Food & Dining': return 'Likely food or dining purchase';
    case 'Transportation': return 'Likely transportation-related payment';
    case 'Travel': return 'Likely travel-related payment';
    case 'Entertainment': return 'Likely entertainment or media service';
    case 'Gaming': return 'Likely gaming-related purchase';
    case 'Shopping': return 'Likely retail or marketplace purchase';
    case 'Utilities': return 'Likely utility or bill payment';
    case 'Uncategorized': return 'Payment purpose unknown';
    default: return `Likely ${merchant.primaryCategory.toLowerCase()} payment`;
  }
}

function money(amountMinor: number, currency: string): string {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amountMinor / 100); } catch { return `${currency} ${(amountMinor / 100).toFixed(2)}`; }
}

export class GuardianEngine {
  private researchRunning = false;
  readonly database: GuardianDatabase;
  constructor(database = new GuardianDatabase()) { this.database = database; }

  async ingest(input: GuardianTransactionInput, allowResearch = true): Promise<TransactionIntelligence> {
    const normalizedMerchant = normalizeMerchantDescriptor(descriptorFor(input)) || 'UNKNOWN';
    this.database.upsertTransaction(input, normalizedMerchant);
    let merchant = this.database.getMerchant(normalizedMerchant);
    if (!merchant) {
      merchant = classifyMerchant(normalizedMerchant);
      this.database.saveMerchant(merchant);
      if (allowResearch && normalizedMerchant !== 'UNKNOWN') this.database.queueResearch(normalizedMerchant);
    }
    const merchantHistory = this.database.listMerchantTransactions(input.walletId, normalizedMerchant, 200);
    const walletHistory = this.database.listTransactions(input.walletId, 1000);
    const subscription = detectSubscription(merchantHistory);
    const duplicate = detectDuplicate(input, merchantHistory);
    const unusual = detectUnusual(input, merchantHistory, walletHistory);
    const intelligence: TransactionIntelligence = {
      transactionId: input.id,
      walletId: input.walletId,
      normalizedMerchant,
      merchant,
      likelyPurpose: purposeFor(merchant),
      confidence: merchant.confidence,
      subscription,
      duplicate,
      unusual,
      analyzedAt: new Date().toISOString(),
    };
    this.database.saveIntelligence(input.id, intelligence);
    if (allowResearch) void this.drainResearchQueue();
    return intelligence;
  }

  async ingestMany(inputs: GuardianTransactionInput[], allowResearch = true): Promise<TransactionIntelligence[]> {
    const output: TransactionIntelligence[] = [];
    for (const input of inputs) output.push(await this.ingest(input, false));
    if (allowResearch) void this.drainResearchQueue();
    return output;
  }

  async drainResearchQueue(): Promise<void> {
    if (this.researchRunning) return;
    this.researchRunning = true;
    try {
      while (true) {
        const merchantKey = this.database.claimResearch();
        if (!merchantKey) break;
        try {
          const researched = await researchMerchant(merchantKey);
          this.database.saveMerchant(researched);
          this.database.completeResearch(merchantKey);
          this.reanalyzeMerchant(merchantKey, researched);
        } catch (error) {
          this.database.failResearch(merchantKey, error);
        }
      }
    } finally {
      this.researchRunning = false;
    }
  }

  private reanalyzeMerchant(normalizedMerchant: string, merchant: MerchantIntelligence): void {
    const rows = this.database.db.prepare('SELECT payload_json FROM transactions WHERE normalized_merchant=? ORDER BY created_at ASC').all(normalizedMerchant) as Array<{ payload_json: string }>;
    for (const row of rows) {
      try {
        const input = JSON.parse(row.payload_json) as GuardianTransactionInput;
        const history = this.database.listMerchantTransactions(input.walletId, normalizedMerchant, 200);
        const walletHistory = this.database.listTransactions(input.walletId, 1000);
        const intelligence: TransactionIntelligence = {
          transactionId: input.id,
          walletId: input.walletId,
          normalizedMerchant,
          merchant,
          likelyPurpose: purposeFor(merchant),
          confidence: merchant.confidence,
          subscription: detectSubscription(history),
          duplicate: detectDuplicate(input, history),
          unusual: detectUnusual(input, history, walletHistory),
          analyzedAt: new Date().toISOString(),
        };
        this.database.saveIntelligence(input.id, intelligence);
      } catch { /* corrupt local row is ignored; server money is never affected */ }
    }
  }

  monitor(walletId: string): GuardianMonitorSummary {
    const intelligence = this.database.listIntelligence(walletId, 5000);
    const transactions = this.database.listTransactions(walletId, 5000);
    const txById = new Map(transactions.map((tx) => [tx.id, tx]));
    const aiCloudSpendMinorByCurrency: Record<string, number> = {};
    const understoodMerchants = new Set<string>();
    const recurringMerchants = new Set<string>();
    for (const item of intelligence) {
      const tx = txById.get(item.transactionId);
      if (!tx) continue;
      if (item.merchant.primaryCategory !== 'Uncategorized') understoodMerchants.add(item.normalizedMerchant);
      if (item.subscription.possible) recurringMerchants.add(item.normalizedMerchant);
      if (tx.status !== 'completed' || !['payment_sent', 'withdrawal'].includes(tx.type)) continue;
      if (item.merchant.primaryCategory === 'AI & Cloud' || item.merchant.primaryCategory === 'Cloud Infrastructure') {
        aiCloudSpendMinorByCurrency[tx.currency] = (aiCloudSpendMinorByCurrency[tx.currency] || 0) + Math.abs(tx.amountMinor);
      }
    }
    return {
      transactionsAnalyzed: intelligence.length,
      companiesUnderstood: understoodMerchants.size,
      aiCloudSpendMinorByCurrency,
      possibleSubscriptions: recurringMerchants.size,
      newMerchants: this.database.firstSeenMerchantCount(walletId, new Date(Date.now() - 30 * 86_400_000).toISOString()),
      unusualTransactions: intelligence.filter((item) => item.unusual.unusual).length,
      researchQueue: this.database.researchQueueCount(),
      guardianStatus: 'ready',
    };
  }

  moneyMap(walletId: string): MoneyMapCategory[] {
    const transactions = this.database.listTransactions(walletId, 5000);
    const intelligence = new Map(this.database.listIntelligence(walletId, 5000).map((item) => [item.transactionId, item]));
    const categories = new Map<string, MoneyMapCategory>();
    for (const tx of transactions) {
      if (tx.status !== 'completed' || !['payment_sent', 'withdrawal'].includes(tx.type)) continue;
      const intel = intelligence.get(tx.id);
      if (!intel) continue;
      const category = intel.merchant.primaryCategory;
      const bucket = categories.get(category) || { category, amountMinorByCurrency: {}, transactionCount: 0, merchants: [] } as MoneyMapCategory;
      bucket.transactionCount += 1;
      bucket.amountMinorByCurrency[tx.currency] = (bucket.amountMinorByCurrency[tx.currency] || 0) + Math.abs(tx.amountMinor);
      let merchant = bucket.merchants.find((item) => item.normalizedMerchant === intel.normalizedMerchant);
      if (!merchant) {
        merchant = { canonicalName: intel.merchant.canonicalName, normalizedMerchant: intel.normalizedMerchant, amountMinorByCurrency: {}, transactionCount: 0 };
        bucket.merchants.push(merchant);
      }
      merchant.transactionCount += 1;
      merchant.amountMinorByCurrency[tx.currency] = (merchant.amountMinorByCurrency[tx.currency] || 0) + Math.abs(tx.amountMinor);
      categories.set(category, bucket);
    }
    return [...categories.values()].sort((a, b) => b.transactionCount - a.transactionCount).map((category) => ({ ...category, merchants: category.merchants.sort((a, b) => b.transactionCount - a.transactionCount) }));
  }

  intelligenceFor(walletId: string, transactionId: string): TransactionIntelligence | null { return this.database.getIntelligenceForWallet(walletId, transactionId); }
  timeline(walletId: string, limit = 30): TransactionIntelligence[] { return this.database.listIntelligence(walletId, Math.min(100, Math.max(1, limit))); }

  clearLocalIntelligence(walletId: string): void { this.database.clearWalletIntelligence(walletId); }

  query(walletId: string, prompt: string): GuardianAiAnswer {
    const text = prompt.toLowerCase();
    const txs = this.database.listTransactions(walletId, 5000);
    const intelligence = this.database.listIntelligence(walletId, 5000);
    const intelById = new Map(intelligence.map((item) => [item.transactionId, item]));
    const completedOutgoing = txs.filter((tx) => tx.status === 'completed' && ['payment_sent', 'withdrawal'].includes(tx.type));
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const previousMonthStart = new Date(monthStart); previousMonthStart.setMonth(previousMonthStart.getMonth() - 1);
    const thisMonth = completedOutgoing.filter((tx) => Date.parse(tx.createdAt) >= monthStart.getTime());
    const previousMonth = completedOutgoing.filter((tx) => { const at = Date.parse(tx.createdAt); return at >= previousMonthStart.getTime() && at < monthStart.getTime(); });

    if (/\b(how much|total).*\b(spend|spent)\b.*\b(this month|month)\b|\b(spend|spent)\b.*\b(this month)\b/.test(text)) {
      const sums: Record<string, number> = {};
      for (const tx of thisMonth) sums[tx.currency] = (sums[tx.currency] || 0) + Math.abs(tx.amountMinor);
      const rendered = Object.entries(sums).map(([currency, amount]) => money(amount, currency)).join(' + ') || '0 in loaded currencies';
      return { answer: `Your completed outgoing WALLET transactions total ${rendered} this month. Different currencies are kept separate.`, cards: Object.entries(sums).map(([currency, amount]) => ({ label: currency, value: money(amount, currency) })), transactionIds: thisMonth.map((tx) => tx.id), merchantKeys: [], disclaimer: 'Deterministic total from completed server transactions only; currencies are never silently combined.' };
    }

    if (/\b(biggest|top|largest)\b.*\b(merchant|company)/.test(text)) {
      const grouped = new Map<string, { name: string; currency: string; amount: number; count: number; ids: string[] }>();
      for (const tx of thisMonth) {
        const intel = intelById.get(tx.id); const name = intel?.merchant.canonicalName || tx.counterpartyDisplayName || tx.merchantDescriptor || 'Unknown merchant'; const key = `${name}|${tx.currency}`;
        const item = grouped.get(key) || { name, currency: tx.currency, amount: 0, count: 0, ids: [] }; item.amount += Math.abs(tx.amountMinor); item.count += 1; item.ids.push(tx.id); grouped.set(key, item);
      }
      const top = [...grouped.values()].sort((a, b) => b.amount - a.amount).slice(0, 8);
      return { answer: top.length ? 'Here are your biggest merchants this month, ranked within their recorded currencies.' : 'No completed outgoing merchant payments are loaded for this month.', cards: top.map((item) => ({ label: `${item.name} · ${item.currency}`, value: `${money(item.amount, item.currency)} · ${item.count} tx` })), transactionIds: top.flatMap((item) => item.ids), merchantKeys: [], disclaimer: 'Ranking never converts or combines different currencies without an authoritative FX basis.' };
    }

    if (/\b(category|categories)\b.*\b(increas|grew|up most|biggest change)/.test(text)) {
      const summarize = (rows: typeof completedOutgoing) => { const map = new Map<string, { category: string; currency: string; amount: number }>(); for (const tx of rows) { const category = intelById.get(tx.id)?.merchant.primaryCategory || tx.category || 'Uncategorized'; const key = `${category}|${tx.currency}`; const item = map.get(key) || { category, currency: tx.currency, amount: 0 }; item.amount += Math.abs(tx.amountMinor); map.set(key, item); } return map; };
      const current = summarize(thisMonth); const previous = summarize(previousMonth); const changes = [...current.entries()].map(([key, item]) => ({ ...item, previous: previous.get(key)?.amount || 0, delta: item.amount - (previous.get(key)?.amount || 0) })).filter((item) => item.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 8);
      return { answer: changes.length ? 'These categories increased the most versus the previous calendar month, with each currency kept separate.' : 'Guardian did not find a positive category increase versus the previous month in the loaded history.', cards: changes.map((item) => ({ label: `${item.category} · ${item.currency}`, value: `+${money(item.delta, item.currency)}` })), transactionIds: [], merchantKeys: [], disclaimer: 'Month-over-month category changes use completed outgoing transactions only and do not mix currencies.' };
    }

    if (/\b(ai|cloud)\b/.test(text) && /\b(spend|spent|how much|total)\b/.test(text)) {
      const matched = thisMonth.filter((tx) => ['AI & Cloud', 'Cloud Infrastructure'].includes(intelById.get(tx.id)?.merchant.primaryCategory || ''));
      const sums: Record<string, number> = {};
      for (const tx of matched) sums[tx.currency] = (sums[tx.currency] || 0) + Math.abs(tx.amountMinor);
      const rendered = Object.entries(sums).map(([currency, amount]) => money(amount, currency)).join(' + ') || '0 in loaded currencies';
      return { answer: `You spent ${rendered} on transactions Guardian classifies as AI & Cloud or Cloud Infrastructure this month.`, cards: [{ label: 'Transactions', value: String(matched.length) }, ...Object.entries(sums).map(([currency, amount]) => ({ label: currency, value: money(amount, currency) }))], transactionIds: matched.map((tx) => tx.id), merchantKeys: [...new Set(matched.map((tx) => intelById.get(tx.id)?.normalizedMerchant).filter(Boolean) as string[])], disclaimer: 'Totals use completed server transactions only; Guardian performs deterministic addition.' };
    }

    if (/subscription|recurring|price increased|price change/.test(text)) {
      const recurring = [...new Map(intelligence.filter((item) => item.subscription.possible).map((item) => [item.normalizedMerchant, item])).values()];
      const wantsIncrease = /increas|price (?:change|up)|more expensive/.test(text);
      const matches = wantsIncrease ? recurring.filter((item) => (item.subscription.priceChangeMinor || 0) > 0) : recurring;
      const label = wantsIncrease ? 'possible recurring-payment price increase' : 'possible recurring-payment pattern';
      return { answer: matches.length ? `Guardian found ${matches.length} ${label}${matches.length === 1 ? '' : 's'}. These are pattern detections, not confirmed subscriptions.` : wantsIncrease ? 'Guardian has not found a recurring-payment price increase in the loaded transaction history.' : 'Guardian has not found a strong recurring-payment pattern in the loaded transaction history.', cards: matches.slice(0, 6).map((item) => ({ label: item.merchant.canonicalName, value: item.subscription.priceChangeMinor ? `${item.subscription.priceChangeMinor > 0 ? '+' : ''}${item.subscription.priceChangeMinor} minor units` : `≈ ${item.subscription.cadenceDays || '?'} days`, tone: item.subscription.priceChangeMinor && item.subscription.priceChangeMinor > 0 ? 'warning' : undefined })), transactionIds: matches.map((item) => item.transactionId), merchantKeys: [...new Set(matches.map((item) => item.normalizedMerchant))], disclaimer: 'Recurring status is inferred from repetition, amount similarity and intervals.' };
    }

    if (/first time|first-time|new merchant|new compan/.test(text)) {
      const firstSeen = new Map<string, typeof completedOutgoing[number]>();
      for (const tx of [...completedOutgoing].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))) {
        const key = intelById.get(tx.id)?.normalizedMerchant;
        if (key && !firstSeen.has(key)) firstSeen.set(key, tx);
      }
      const monthFirsts = [...firstSeen.entries()].filter(([, tx]) => Date.parse(tx.createdAt) >= monthStart.getTime());
      return { answer: monthFirsts.length ? `You paid ${monthFirsts.length} merchant${monthFirsts.length === 1 ? '' : 's'} for the first observed time in the loaded history this month.` : 'Guardian did not find a merchant whose first observed outgoing payment falls in this month.', cards: monthFirsts.slice(0, 8).map(([key, tx]) => ({ label: intelById.get(tx.id)?.merchant.canonicalName || key, value: money(Math.abs(tx.amountMinor), tx.currency) })), transactionIds: monthFirsts.map(([, tx]) => tx.id), merchantKeys: monthFirsts.map(([key]) => key), disclaimer: '“First time” means first observed in the transaction history currently loaded into Guardian; older server history may change this result.' };
    }

    if (/unusual|duplicate|review/.test(text)) {
      const unusual = intelligence.filter((item) => item.unusual.unusual || item.duplicate.possible);
      return { answer: unusual.length ? `Guardian found ${unusual.length} payment${unusual.length === 1 ? '' : 's'} worth reviewing. This is not a fraud determination.` : 'Guardian did not find unusual or near-duplicate signals in the loaded history.', cards: unusual.slice(0, 8).map((item) => ({ label: item.merchant.canonicalName, value: item.duplicate.possible ? 'Possible duplicate · review recommended' : `Unusual score ${item.unusual.score}/100`, tone: 'warning' })), transactionIds: unusual.map((item) => item.transactionId), merchantKeys: [...new Set(unusual.map((item) => item.normalizedMerchant))], disclaimer: 'Guardian only recommends review; authoritative fraud/risk decisions belong to the server risk system.' };
    }

    const merchantQuery = intelligence.find((item) => text.includes(item.merchant.canonicalName.toLowerCase()) || text.includes(item.normalizedMerchant.toLowerCase()));
    if (merchantQuery) return { answer: `${merchantQuery.merchant.canonicalName}: ${merchantQuery.merchant.description || merchantQuery.likelyPurpose}. Category: ${merchantQuery.merchant.primaryCategory}. Confidence: ${merchantQuery.confidence}.`, cards: [{ label: 'Category', value: merchantQuery.merchant.primaryCategory }, { label: 'Confidence', value: merchantQuery.confidence }, { label: 'Observed payments', value: String(intelligence.filter((item) => item.normalizedMerchant === merchantQuery.normalizedMerchant).length) }], transactionIds: intelligence.filter((item) => item.normalizedMerchant === merchantQuery.normalizedMerchant).map((item) => item.transactionId), merchantKeys: [merchantQuery.normalizedMerchant], disclaimer: 'Guardian identifies the merchant/company and likely payment type; it does not claim to know your personal reason for paying.' };

    return { answer: 'Guardian can answer deterministic questions about loaded transactions, merchants, AI & Cloud spending, possible subscriptions, price changes, new merchants, unusual payments and duplicates.', cards: [{ label: 'Analyzed', value: String(intelligence.length) }, { label: 'Companies', value: String(new Set(intelligence.map((item) => item.normalizedMerchant)).size) }], transactionIds: [], merchantKeys: [], disclaimer: 'Money authority remains with the WALLET server. Guardian is local intelligence only.' };
  }
}
