import { networkBridge } from '@/lib/bridge.js';
import { CURRENCY_CODES, CURRENCY_META } from '@/lib/currencyEngine.js';

const API_URL = 'https://open.er-api.com/v6/latest/USD';
const CACHE_KEY = 'wallet-fx-pairs-v3';

const safeCode = (value) => {
  const code = String(value || '').trim().toUpperCase();
  return CURRENCY_CODES.includes(code) ? code : '';
};

const readCache = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const writeCache = (value) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(value));
  } catch {
    // Optional renderer cache.
  }
};

const deriveRate = (rates, base, quote) => {
  if (base === quote) return 1;
  const baseRate = base === 'USD' ? 1 : Number(rates?.[base]);
  const quoteRate = quote === 'USD' ? 1 : Number(rates?.[quote]);
  if (!Number.isFinite(baseRate) || baseRate <= 0 || !Number.isFinite(quoteRate) || quoteRate <= 0) return null;
  return quoteRate / baseRate;
};

export async function fetchReferenceRate(baseInput, quoteInput) {
  const base = safeCode(baseInput);
  const quote = safeCode(quoteInput);
  if (!base || !quote) throw new Error('Choose two supported currencies.');
  if (base === quote) {
    return {
      base,
      quote,
      rate: 1,
      date: new Date().toISOString().slice(0, 10),
      source: 'Identity rate',
      cached: false,
    };
  }

  const pairKey = `${base}-${quote}`;

  try {
    const payload = await networkBridge.fetchJson(API_URL);
    if (!payload || payload.result !== 'success' || typeof payload.rates !== 'object') {
      throw new Error('Currency provider returned an invalid response.');
    }

    const rate = deriveRate(payload.rates, base, quote);
    if (!rate) {
      const unsupported = [base, quote].filter((code) => !Number.isFinite(Number(payload.rates?.[code])) && code !== 'USD');
      const label = unsupported.map((code) => CURRENCY_META[code]?.name || code).join(', ');
      throw new Error(`Latest reference rate unavailable for ${label || `${base}/${quote}`}.`);
    }

    const updateUnix = Number(payload.time_last_update_unix);
    const result = {
      base,
      quote,
      rate,
      date: Number.isFinite(updateUnix) && updateUnix > 0
        ? new Date(updateUnix * 1000).toISOString().slice(0, 10)
        : '',
      source: 'ExchangeRate-API Open Access · daily reference rate',
      attribution: 'Rates by Exchange Rate API',
      cached: false,
      fetchedAt: new Date().toISOString(),
    };

    const cache = readCache();
    cache[pairKey] = result;
    writeCache(cache);
    return result;
  } catch (error) {
    const cache = readCache();
    const cached = cache[pairKey];
    if (cached && Number.isFinite(Number(cached.rate)) && Number(cached.rate) > 0) {
      return {
        ...cached,
        cached: true,
        source: 'Last saved ExchangeRate-API reference rate',
      };
    }
    throw new Error(error?.message || 'Currency service is currently unavailable.');
  }
}

export const budgetCurrencies = CURRENCY_CODES.map((code) => [
  code,
  CURRENCY_META[code]?.name || code,
]);
