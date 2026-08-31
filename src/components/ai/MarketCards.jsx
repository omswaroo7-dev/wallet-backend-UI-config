import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { fetchMarketQuotes } from '@/lib/marketClient.js';
import { absoluteMarketChange, marketDirection, marketRefreshIntervalMs, marketSeriesStats } from '@/lib/marketPresentation.js';

function money(value, currency) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'USD', maximumFractionDigits: n >= 100 ? 2 : 4 }).format(n);
  } catch {
    return `${currency || ''} ${n.toLocaleString()}`.trim();
  }
}
function pct(value) { const n = Number(value); return Number.isFinite(n) ? `${n > 0 ? '+' : ''}${n.toFixed(2)}%` : '—'; }
function time(value) { try { return new Date(value).toLocaleString(); } catch { return ''; } }
function shortDate(value) { try { return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch { return ''; } }

function Sparkline({ points = [], direction = 'flat', currency = 'USD' }) {
  const [activePoint, setActivePoint] = useState(null);
  const normalized = points.map((point, index) => ({ index, time: point?.time || '', value: Number(point?.value ?? point) })).filter((point) => Number.isFinite(point.value));
  if (normalized.length < 2) return null;
  const stats = marketSeriesStats(normalized);
  const min = stats.low.value;
  const max = stats.high.value;
  const span = max - min || 1;
  const toX = (index) => (index / (normalized.length - 1)) * 100;
  const toY = (value) => 30 - ((value - min) / span) * 26;
  const coords = normalized.map((point, index) => `${toX(index)},${toY(point.value)}`).join(' ');
  const description = `${direction === 'up' ? 'Rising' : direction === 'down' ? 'Falling' : 'Flat'} market history. High ${money(max, currency)}, low ${money(min, currency)}.`;
  return (
    <div className="market-sparkline-wrap">
      <svg className={`market-sparkline ${direction}`} viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label={description}>
        <polyline points={coords} />
        {normalized.map((point, index) => {
          const x = toX(index);
          const y = toY(point.value);
          const label = `${point.time ? time(point.time) : `Point ${index + 1}`} · ${money(point.value, currency)}`;
          return (
            <circle className="market-sparkline-hit" key={`${point.time}-${index}`} cx={x} cy={y} r="1.8" tabIndex="0" aria-label={label}
              onPointerEnter={() => setActivePoint({ ...point, x, y })} onPointerLeave={() => setActivePoint(null)}
              onFocus={() => setActivePoint({ ...point, x, y })} onBlur={() => setActivePoint(null)}>
              <title>{label}</title>
            </circle>
          );
        })}
        <circle className="market-extreme-dot high" cx={toX(stats.high.index)} cy={toY(stats.high.value)} r="2.25"><title>{`Period high · ${shortDate(stats.high.time)} · ${money(stats.high.value, currency)}`}</title></circle>
        <circle className="market-extreme-dot low" cx={toX(stats.low.index)} cy={toY(stats.low.value)} r="2.25"><title>{`Period low · ${shortDate(stats.low.time)} · ${money(stats.low.value, currency)}`}</title></circle>
        <text className="market-extreme-label high" x={Math.min(96, Math.max(2, toX(stats.high.index)))} y={Math.max(6, toY(stats.high.value) - 2)}>H</text>
        <text className="market-extreme-label low" x={Math.min(96, Math.max(2, toX(stats.low.index)))} y={Math.min(31, toY(stats.low.value) + 5)}>L</text>
      </svg>
      {activePoint && <div className="market-sparkline-tooltip" role="status" style={{ left: `${Math.min(88, Math.max(12, activePoint.x))}%`, top: `${Math.min(84, Math.max(10, (activePoint.y / 32) * 100))}%` }}>
        <span>{activePoint.time ? time(activePoint.time) : `Point ${activePoint.index + 1}`}</span>
        <strong>{money(activePoint.value, currency)}</strong>
      </div>}
    </div>
  );
}

function QuoteBody({ quote, compact = false }) {
  const direction = marketDirection(quote?.dayChangePercent);
  const absolute = absoluteMarketChange(quote);
  const stats = marketSeriesStats(quote?.points || []);
  const high = Number.isFinite(Number(quote?.periodHigh)) ? Number(quote.periodHigh) : stats?.high.value;
  const low = Number.isFinite(Number(quote?.periodLow)) ? Number(quote.periodLow) : stats?.low.value;
  return (
    <div className={`market-quote-body ${direction.key} ${compact ? 'compact' : ''}`}>
      <div className="market-quote-main">
        <div><strong title={quote?.name}>{quote?.name || quote?.symbol}</strong><small>{quote?.symbol}</small></div>
        <div className="market-quote-price">
          <strong>{money(quote?.price, quote?.currency)}</strong>
          <span aria-label={`${direction.label} ${Math.abs(Number(quote?.dayChangePercent) || 0).toFixed(2)} percent`}>{direction.symbol} {pct(quote?.dayChangePercent)}</span>
          {absolute !== null && <small>{absolute > 0 ? '+' : ''}{money(absolute, quote?.currency)}</small>}
        </div>
      </div>
      <Sparkline points={quote?.points} direction={direction.key} currency={quote?.currency} />
      {(Number.isFinite(high) || Number.isFinite(low)) && <div className="market-range" aria-label="Recent period range">
        <span><small>High</small><strong>{money(high, quote?.currency)}</strong></span>
        <span><small>Low</small><strong>{money(low, quote?.currency)}</strong></span>
      </div>}
      {!compact && <footer><span>{quote?.timestamp ? `Updated ${time(quote.timestamp)}` : 'Latest available'}</span><span>{quote?.source || ''}</span></footer>}
    </div>
  );
}

export function MarketQuoteCard({ quote, onRefresh, refreshing = false }) {
  return <article className="market-card market-quote-card"><QuoteBody quote={quote} />{onRefresh && <button className="market-refresh" type="button" onClick={onRefresh} disabled={refreshing} aria-label={`Refresh ${quote?.name || quote?.symbol} quote`}><RefreshCw size={14} />{refreshing ? 'Refreshing…' : 'Refresh'}</button>}</article>;
}
export function MarketComparisonCard({ quotes = [] }) {
  return <article className="market-card market-comparison-card"><header><strong>Market comparison</strong><small>Live public reference data</small></header><div>{quotes.map((quote) => <QuoteBody key={quote.symbol} quote={quote} compact />)}</div></article>;
}

export function MarketMessageCards({ market, liveData = true }) {
  const initial = Array.isArray(market?.quotes) ? market.quotes : [];
  const [quotes, setQuotes] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  useEffect(() => { setQuotes(initial); setError(''); }, [market]);
  const symbols = useMemo(() => initial.map((quote) => quote.symbol).filter(Boolean), [initial]);
  const refresh = async () => {
    if (!liveData || !symbols.length) return;
    setRefreshing(true);
    try {
      const next = await fetchMarketQuotes(symbols);
      if (mounted.current) { setQuotes(next); setError(''); }
    } catch {
      if (mounted.current) setError('Live market data unavailable.');
    } finally {
      if (mounted.current) setRefreshing(false);
    }
  };
  useEffect(() => {
    if (!liveData || !symbols.length) return undefined;
    let disposed = false;
    let timer = null;
    const clear = () => { if (timer !== null) { window.clearInterval(timer); timer = null; } };
    const poll = async () => {
      if (disposed || document.visibilityState !== 'visible') return;
      try {
        const next = await fetchMarketQuotes(symbols);
        if (!disposed) { setQuotes(next); setError(''); }
      } catch {
        if (!disposed) setError('Live market data unavailable.');
      }
    };
    const syncVisibility = () => {
      clear();
      if (!disposed && document.visibilityState === 'visible') timer = window.setInterval(() => void poll(), marketRefreshIntervalMs());
    };
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => { disposed = true; clear(); document.removeEventListener('visibilitychange', syncVisibility); };
  }, [liveData, symbols.join('|')]);
  if (!market) return null;
  if (!liveData) return <p className="market-unavailable">Live market data unavailable.</p>;
  if (error && !quotes.length) return <p className="market-unavailable">{error}</p>;
  if (market.mode === 'comparison') return <><MarketComparisonCard quotes={quotes} />{error && <p className="market-unavailable">{error}</p>}</>;
  const quote = quotes[0];
  if (!quote) return <p className="market-unavailable">Live market data unavailable.</p>;
  return <><MarketQuoteCard quote={quote} onRefresh={() => void refresh()} refreshing={refreshing} />{market.mode === 'history' && <div className="market-history-caption">Recent daily history · {quote.points?.length || 0} points</div>}{error && <p className="market-unavailable">{error}</p>}</>;
}
