import currencyManifest from '../../currency-manifest.json';

export const SUPPORTED_CURRENCIES = currencyManifest.currencies.map((item) => ({
  ...item,
  locale: 'en-US',
}));

export const CURRENCY_CODES = SUPPORTED_CURRENCIES.map((item) => item.code);
export const CURRENCY_META = Object.fromEntries(SUPPORTED_CURRENCIES.map((item) => [item.code, item]));
export const PROVIDER_UNSUPPORTED_CODES = Object.freeze(
  SUPPORTED_CURRENCIES.filter((item) => item.providerSupported === false).map((item) => item.code),
);

export const FALLBACK_USD_RATES = Object.freeze({ USD: 1 });

const OPEN_API_URL = 'https://open.er-api.com/v6/latest/USD';
const FRANKFURTER_API_BASE = 'https://api.frankfurter.dev/v2';
const CACHE_KEY = 'wallet-global-fx-v3';
const CACHE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 10000;

const normalizeCode = (value, fallback = 'USD') => {
  const code = String(value || '').trim().toUpperCase();
  return CURRENCY_META[code] ? code : fallback;
};

export const hasRate = (rates, code) => {
  const normalized = normalizeCode(code);
  if (normalized === 'USD') return true;
  const value = Number(rates?.[normalized]);
  if (Number.isFinite(value) && value > 0) return true;
  const fallback = Number(FALLBACK_USD_RATES[normalized]);
  return Number.isFinite(fallback) && fallback > 0;
};

export const safeRate = (rates, code) => {
  const normalized = normalizeCode(code);
  if (normalized === 'USD') return 1;
  const value = Number(rates?.[normalized]);
  if (Number.isFinite(value) && value > 0) return value;
  const fallback = Number(FALLBACK_USD_RATES[normalized]);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : null;
};

export const convertFromUsd = (amountUsd, currency, rates) => {
  const amount = Number(amountUsd);
  const rate = safeRate(rates, currency);
  if (!Number.isFinite(amount)) return 0;
  if (!rate) return null;
  return amount * rate;
};

export const convertToUsd = (amount, currency, rates) => {
  const number = Number(amount);
  const rate = safeRate(rates, currency);
  if (!Number.isFinite(number)) return 0;
  if (!rate) return null;
  return number / rate;
};

export const convertCurrency = (amount, fromCurrency, toCurrency, rates) => {
  const from = normalizeCode(fromCurrency);
  const to = normalizeCode(toCurrency);
  const number = Number(amount);
  if (!Number.isFinite(number)) return 0;
  if (from === to) return number;
  const usd = convertToUsd(number, from, rates);
  if (usd === null) return null;
  return convertFromUsd(usd, to, rates);
};

const fractionDigitsFor = (code) => {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits;
  } catch {
    return 2;
  }
};

const symbolNeedsSpace = (symbol) => (
  /^[A-Za-z]/.test(symbol)
  || symbol.length > 3
  || /[\u0600-\u06FF]/.test(symbol)
);

export const formatCurrency = (amount, currency = 'USD', options = {}) => {
  const code = normalizeCode(currency);
  const meta = CURRENCY_META[code];
  const number = Number(amount);

  if (!Number.isFinite(number)) return `${meta.symbol}${symbolNeedsSpace(meta.symbol) ? ' ' : ''}—`;

  const digits = options.compact
    ? 0
    : options.maximumFractionDigits ?? fractionDigitsFor(code);

  const formatter = new Intl.NumberFormat(meta.locale || 'en-US', {
    minimumFractionDigits: options.minimumFractionDigits ?? digits,
    maximumFractionDigits: digits,
    notation: options.compact ? 'compact' : 'standard',
    useGrouping: true,
  });

  const sign = number < 0 ? '-' : '';
  const formatted = formatter.format(Math.abs(number));
  const spacer = symbolNeedsSpace(meta.symbol) ? ' ' : '';
  return `${sign}${meta.symbol}${spacer}${formatted}`;
};

export const formatUsdValue = (amountUsd, currency, rates, options = {}) => {
  const converted = convertFromUsd(amountUsd, currency, rates);
  return formatCurrency(converted, currency, options);
};

export const formatRate = (rate) => {
  const number = Number(rate);
  if (!Number.isFinite(number) || number <= 0) return '—';
  if (number >= 1000) return number.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (number >= 100) return number.toLocaleString(undefined, { maximumFractionDigits: 3 });
  if (number >= 1) return number.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 6 });
  return number.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 8 });
};

const readCache = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (!parsed || typeof parsed !== 'object' || !parsed.rates || typeof parsed.rates !== 'object') return null;
    const fetchedAt = Date.parse(parsed.fetchedAt || '');
    if (Number.isFinite(fetchedAt) && Date.now() - fetchedAt > CACHE_MAX_AGE_MS) return null;
    const rates = { ...FALLBACK_USD_RATES };
    for (const code of CURRENCY_CODES) {
      const rate = Number(parsed.rates?.[code]);
      if (Number.isFinite(rate) && rate > 0) rates[code] = rate;
    }
    rates.USD = 1;
    return { ...parsed, rates };
  } catch {
    return null;
  }
};

const writeCache = (payload) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Browser cache is optional and contains reference-rate data only.
  }
};

const fetchJsonWithTimeout = async (url, externalFetch) => {
  if (typeof externalFetch === 'function') return externalFetch(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`FX service returned ${response.status}.`);
    return response.json();
  } finally {
    clearTimeout(timer);
  }
};

const parseOpenAccessRates = (payload) => {
  if (!payload || payload.result !== 'success' || typeof payload.rates !== 'object') {
    throw new Error('Open FX provider returned an invalid payload.');
  }

  const rates = { USD: 1 };
  for (const code of CURRENCY_CODES) {
    const rate = Number(payload.rates[code]);
    if (Number.isFinite(rate) && rate > 0) rates[code] = rate;
  }

  const updateUnix = Number(payload.time_last_update_unix);
  const rateDate = Number.isFinite(updateUnix) && updateUnix > 0
    ? new Date(updateUnix * 1000).toISOString().slice(0, 10)
    : '';

  return {
    rates,
    rateDate,
    providerUpdatedAt: String(payload.time_last_update_utc || ''),
  };
};

export async function fetchGlobalUsdRates(externalFetch) {
  try {
    const payload = await fetchJsonWithTimeout(OPEN_API_URL, externalFetch);
    const parsed = parseOpenAccessRates(payload);
    const rates = { ...FALLBACK_USD_RATES, ...parsed.rates, USD: 1 };
    const unavailable = CURRENCY_CODES.filter((code) => !hasRate(rates, code));

    const result = {
      base: 'USD',
      rates,
      rateDate: parsed.rateDate || new Date().toISOString().slice(0, 10),
      providerUpdatedAt: parsed.providerUpdatedAt,
      fetchedAt: new Date().toISOString(),
      source: 'ExchangeRate-API Open Access · daily reference rates',
      attribution: 'Rates by Exchange Rate API',
      cached: false,
      unavailable,
      coverageCount: CURRENCY_CODES.length - unavailable.length,
    };

    writeCache(result);
    return result;
  } catch (error) {
    const cached = readCache();
    if (cached) {
      const unavailable = CURRENCY_CODES.filter((code) => !hasRate(cached.rates, code));
      return {
        ...cached,
        cached: true,
        source: 'Cached ExchangeRate-API reference rates',
        unavailable,
        coverageCount: CURRENCY_CODES.length - unavailable.length,
        error: error?.message || 'Unable to refresh FX rates.',
      };
    }

    const rates = { ...FALLBACK_USD_RATES };
    const unavailable = CURRENCY_CODES.filter((code) => !hasRate(rates, code));
    return {
      base: 'USD',
      rates,
      rateDate: '',
      providerUpdatedAt: '',
      fetchedAt: '',
      source: 'Offline fallback · USD identity rate only',
      attribution: '',
      cached: true,
      unavailable,
      coverageCount: CURRENCY_CODES.length - unavailable.length,
      error: error?.message || 'Unable to refresh FX rates.',
    };
  }
}

export async function fetchPairTrend(baseInput, quoteInput, externalFetch, days = 14) {
  const base = normalizeCode(baseInput);
  const quote = normalizeCode(quoteInput);
  if (base === quote) {
    return Array.from({ length: Math.max(2, days) }, (_, index) => ({ date: String(index), rate: 1 }));
  }

  const to = new Date();
  const from = new Date(to.getTime() - Math.max(5, days) * 86400000);
  const fromDate = from.toISOString().slice(0, 10);
  const toDate = to.toISOString().slice(0, 10);

  try {
    const payload = await fetchJsonWithTimeout(
      `${FRANKFURTER_API_BASE}/rates?base=${base}&quotes=${quote}&from=${fromDate}&to=${toDate}`,
      externalFetch,
    );
    const rows = Array.isArray(payload) ? payload : [];
    return rows
      .filter((row) => String(row?.quote || '').toUpperCase() === quote && Number(row?.rate) > 0)
      .map((row) => ({ date: String(row.date || ''), rate: Number(row.rate) }))
      .slice(-days);
  } catch {
    return [];
  }
}

const COMMON_ALIASES = [
  ['USD', ['dollar', 'dollars', 'us dollar', 'us dollars', 'american dollar']],
  ['INR', ['rupee', 'rupees', 'indian rupee', 'indian rupees']],
  ['EUR', ['euro', 'euros']],
  ['GBP', ['pound', 'pounds', 'sterling', 'british pound']],
  ['JPY', ['yen', 'japanese yen']],
  ['AED', ['uae dirham', 'emirati dirham']],
  ['CNY', ['yuan', 'renminbi', 'chinese yuan']],
  ['KRW', ['won', 'south korean won', 'korean won']],
  ['CHF', ['swiss franc']],
  ['CAD', ['canadian dollar']],
  ['AUD', ['australian dollar']],
  ['NZD', ['new zealand dollar']],
  ['SGD', ['singapore dollar']],
];

export const parseCurrencyName = (input, fallback = 'USD') => {
  const text = String(input || '').toLowerCase();
  const codeMatch = CURRENCY_CODES.find((code) => new RegExp(`\\b${code.toLowerCase()}\\b`, 'i').test(text));
  if (codeMatch) return codeMatch;

  for (const [code, aliases] of COMMON_ALIASES) {
    if (aliases.some((alias) => text.includes(alias))) return code;
  }

  const byName = SUPPORTED_CURRENCIES
    .slice()
    .sort((a, b) => b.name.length - a.name.length)
    .find((item) => text.includes(item.name.toLowerCase()));

  return byName?.code || normalizeCode(fallback);
};
