import { networkBridge } from '@/lib/bridge.js';
import { marketSeriesStats } from '@/lib/marketPresentation.js';

const SYMBOL_ALIASES = [
  ['AAPL', ['apple', 'aapl']],
  ['MSFT', ['microsoft', 'msft']],
  ['TSLA', ['tesla', 'tsla']],
  ['NVDA', ['nvidia', 'nvda']],
  ['GOOGL', ['google', 'alphabet', 'googl']],
  ['AMZN', ['amazon', 'amzn']],
  ['META', ['meta', 'facebook']],
  ['BTC-USD', ['bitcoin', 'btc']],
  ['ETH-USD', ['ethereum', 'ether', 'eth']],
  ['GC=F', ['gold', 'gold futures']],
  ['SI=F', ['silver', 'silver futures']],
  ['CL=F', ['oil', 'crude', 'wti', 'crude oil']],
  ['^GSPC', ['s&p', 's&p 500', 'sp500', 's&p500']],
  ['^IXIC', ['nasdaq', 'nasdaq composite']],
  ['^DJI', ['dow', 'dow jones']],
];

const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const percent = (current, previous) => previous ? ((current - previous) / previous) * 100 : 0;

export const detectMarketSymbols = (prompt) => {
  const text = String(prompt || '').toLowerCase(); const found=[];
  for (const [symbol, aliases] of SYMBOL_ALIASES) if (aliases.some((alias) => text.includes(alias))) found.push(symbol);
  for (const match of String(prompt || '').matchAll(/(?:ticker|symbol|stock)\s*[:=]?\s*\$?([A-Za-z]{1,6})\b/gi)) found.push(match[1].toUpperCase());
  return [...new Set(found)];
};
export const detectMarketSymbol = (prompt) => detectMarketSymbols(prompt)[0] || '';

const chartUrl = (symbol) => `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1mo&interval=1d&includePrePost=false&events=div%2Csplits`;
const quoteUrl = (symbol) => `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(symbol)}`;

export async function fetchMarketQuote(symbolInput) {
  const symbol = String(symbolInput || '').trim().toUpperCase();
  if (!symbol || symbol.length > 15) throw new Error('Enter a valid market symbol.');

  let quote = null;
  try {
    const quotePayload = await networkBridge.fetchJson(quoteUrl(symbol));
    quote = quotePayload?.quoteResponse?.result?.[0] || null;
  } catch {
    quote = null;
  }

  const payload = await networkBridge.fetchJson(chartUrl(symbol));
  const result = payload?.chart?.result?.[0];
  if (!result) throw new Error(payload?.chart?.error?.description || 'Market quote is unavailable.');
  const meta = result.meta || {};
  const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
  const closes = result.indicators?.quote?.[0]?.close || [];
  const points = closes
    .map((close, index) => ({ time: timestamps[index] ? new Date(timestamps[index] * 1000).toISOString() : '', value: Number(close) }))
    .filter((point) => Number.isFinite(point.value));
  const current = finite(quote?.regularMarketPrice ?? meta.regularMarketPrice ?? points.at(-1)?.value);
  const previousClose = finite(quote?.regularMarketPreviousClose ?? meta.chartPreviousClose ?? meta.previousClose ?? points.at(-2)?.value, current);
  const monthStart = finite(points[0]?.value, previousClose);
  const visiblePoints = points.slice(-22);
  const stats = marketSeriesStats(visiblePoints);

  return {
    symbol,
    name: String(quote?.shortName || quote?.longName || meta.shortName || meta.longName || symbol),
    price: current,
    currency: String(quote?.currency || meta.currency || 'USD'),
    exchange: String(quote?.fullExchangeName || meta.exchangeName || ''),
    marketCap: Number.isFinite(Number(quote?.marketCap)) ? Number(quote.marketCap) : null,
    dayChangePercent: percent(current, previousClose),
    monthChangePercent: percent(current, monthStart),
    previousClose,
    timestamp: new Date((finite(quote?.regularMarketTime ?? meta.regularMarketTime, Date.now() / 1000)) * 1000).toISOString(),
    points: visiblePoints,
    periodHigh: stats?.high.value ?? null,
    periodLow: stats?.low.value ?? null,
    peakPoint: stats?.high ?? null,
    troughPoint: stats?.low ?? null,
    source: 'Yahoo Finance market data',
  };
}

export async function fetchMarketQuotes(symbolInputs) {
  const symbols=[...new Set((symbolInputs||[]).map((item)=>String(item||'').trim().toUpperCase()).filter(Boolean))].slice(0,6);
  const settled=await Promise.allSettled(symbols.map(fetchMarketQuote)); const values=settled.filter((item)=>item.status==='fulfilled').map((item)=>item.value);
  if(!values.length)throw new Error('Live market data unavailable.'); return values;
}

export async function fetchMarketOverview() {
  const symbols = ['^GSPC', '^IXIC', '^DJI'];
  const settled = await Promise.allSettled(symbols.map(fetchMarketQuote));
  const values = settled.filter((item) => item.status === 'fulfilled').map((item) => item.value);
  if (!values.length) throw new Error('Market overview data is currently unavailable.');
  return values;
}

const COUNTRY_ALIASES = {
  us: 'US', usa: 'US', 'united states': 'US', america: 'US',
  india: 'IN', indian: 'IN',
  uk: 'GB', britain: 'GB', 'united kingdom': 'GB',
  japan: 'JP', japanese: 'JP',
  canada: 'CA', canadian: 'CA',
  australia: 'AU', australian: 'AU',
  uae: 'ARE', 'united arab emirates': 'ARE', emirates: 'ARE',
};

export const detectInflationCountry = (prompt) => {
  const text = String(prompt || '').toLowerCase();
  for (const [alias, code] of Object.entries(COUNTRY_ALIASES)) if (text.includes(alias)) return code;
  return 'US';
};

export async function fetchInflation(countryCode = 'US') {
  const code = String(countryCode || 'US').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'US';
  const url = `https://api.worldbank.org/v2/country/${encodeURIComponent(code)}/indicator/FP.CPI.TOTL.ZG?format=json&per_page=10`;
  const payload = await networkBridge.fetchJson(url);
  const rows = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
  const latest = rows.find((row) => Number.isFinite(Number(row?.value)));
  if (!latest) throw new Error('Latest official inflation data is unavailable for that region.');
  return {
    country: String(latest.country?.value || code),
    countryCode: code,
    year: String(latest.date || ''),
    value: Number(latest.value),
    source: 'World Bank annual CPI inflation',
  };
}

export const compactNumber = (value, currency = 'USD') => {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: currency ? 'currency' : 'decimal',
    currency: currency || undefined,
    notation: 'compact',
    maximumFractionDigits: 2,
  }).format(number);
};
