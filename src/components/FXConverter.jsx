import { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, RefreshCw, TrendingUp } from 'lucide-react';
import { useUiStore } from '@/stores/uiStore';
import { networkBridge } from '@/lib/bridge.js';
import { CURRENCY_META, SUPPORTED_CURRENCIES, convertCurrency, fetchPairTrend, formatCurrency, formatRate, hasRate } from '@/lib/currencyEngine.js';

function TrendLine({ values }) {
  const points = useMemo(() => {
    if (!Array.isArray(values) || values.length < 2) return '';
    const clean = values.map(Number).filter(Number.isFinite);
    if (clean.length < 2) return '';
    const min = Math.min(...clean); const max = Math.max(...clean); const span = max - min || 1;
    return clean.map((value, index) => `${(index / (clean.length - 1) * 100).toFixed(2)},${(40 - ((value - min) / span) * 34).toFixed(2)}`).join(' ');
  }, [values]);
  return <svg className="fx-sparkline" viewBox="0 0 100 44" preserveAspectRatio="none" aria-hidden="true">{points ? <polyline points={points} /> : <line x1="0" y1="22" x2="100" y2="22" />}</svg>;
}

export default function FXConverter({ compact = false, initialFrom = 'USD', initialTo }) {
  const selectedCurrency = useUiStore((state) => state.displayCurrency);
  const fx = useUiStore((state) => state.fx);
  const refreshFx = useUiStore((state) => state.refreshFx);
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo || (selectedCurrency === 'USD' ? 'INR' : selectedCurrency));
  const [amount, setAmount] = useState('1000');
  const [trend, setTrend] = useState([]);
  const [trendState, setTrendState] = useState('idle');

  useEffect(() => {
    let active = true;
    if (!hasRate(fx.rates, from) || !hasRate(fx.rates, to)) { setTrend([]); setTrendState('empty'); return () => { active = false; }; }
    setTrendState('loading');
    fetchPairTrend(from, to, (url) => networkBridge.fetchJson(url), compact ? 10 : 14)
      .then((rows) => { if (!active) return; setTrend(rows.map((row) => row.rate)); setTrendState(rows.length ? 'ready' : 'empty'); })
      .catch(() => { if (active) setTrendState('error'); });
    return () => { active = false; };
  }, [from, to, compact, fx.rates]);

  const numericAmount = Math.max(0, Number(String(amount).replaceAll(',', '')) || 0);
  const converted = convertCurrency(numericAmount, from, to, fx.rates);
  const directRate = convertCurrency(1, from, to, fx.rates);
  const inverseRate = typeof directRate === 'number' && directRate > 0 ? 1 / directRate : null;
  const swap = () => { setFrom(to); setTo(from); };
  const rateAvailable = typeof directRate === 'number' && directRate > 0 && typeof converted === 'number';

  return <section className={`fx-converter-card ${compact ? 'compact' : ''}`}>
    <header><div><span className="fx-kicker"><TrendingUp size={14} /> REFERENCE FX · NOT EXECUTABLE</span><h3>Currency Converter</h3></div><button className="fx-refresh" onClick={() => void refreshFx(true)} disabled={fx.status === 'loading'} aria-label="Refresh reference rates"><RefreshCw className={fx.status === 'loading' ? 'spin' : ''} size={16} /></button></header>
    <div className="fx-converter-grid">
      <label><span>From</span><div><select value={from} onChange={(event) => setFrom(event.target.value)}>{SUPPORTED_CURRENCIES.map((item) => <option key={item.code} value={item.code} disabled={!hasRate(fx.rates, item.code)}>{item.code} · {item.symbol} · {item.name}{hasRate(fx.rates, item.code) ? '' : ' · rate unavailable'}</option>)}</select><input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^0-9.,]/g, ''))} aria-label={`Amount in ${from}`} /></div></label>
      <button className="fx-swap" onClick={swap} aria-label="Swap currencies" disabled={!hasRate(fx.rates, from) || !hasRate(fx.rates, to)}><ArrowRightLeft size={18} /></button>
      <label><span>To</span><div><select value={to} onChange={(event) => setTo(event.target.value)}>{SUPPORTED_CURRENCIES.map((item) => <option key={item.code} value={item.code} disabled={!hasRate(fx.rates, item.code)}>{item.code} · {item.symbol} · {item.name}{hasRate(fx.rates, item.code) ? '' : ' · rate unavailable'}</option>)}</select><output>{rateAvailable ? formatCurrency(converted, to) : 'Rate unavailable'}</output></div></label>
    </div>
    <div className="fx-rate-row"><span>1 {from} = <strong>{rateAvailable ? formatRate(directRate) : '—'} {to}</strong></span><span>1 {to} = {inverseRate ? formatRate(inverseRate) : '—'} {from}</span></div>
    <div className="fx-trend-zone"><TrendLine values={trend} /><div><small>{trendState === 'ready' ? `${trend.length}-point reference trend` : trendState === 'loading' ? 'Loading reference trend…' : 'Reference trend unavailable'}</small><span>{fx.rateDate ? `Rate date ${fx.rateDate}` : 'No current reference set loaded'}</span></div></div>
    <footer><span><strong>No payment quote</strong><small>{rateAvailable ? `Reference conversion: ${formatCurrency(converted, to)}` : 'WALLET will not invent a rate.'}</small></span><span><small>{fx.cached ? 'Cached reference data' : fx.source}{fx.attribution ? ` · ${fx.attribution}` : ''}</small><strong>{CURRENCY_META[to]?.name || to}</strong></span></footer>
  </section>;
}
