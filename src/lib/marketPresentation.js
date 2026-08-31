export function marketDirection(change) {
  const value = Number(change);
  if (!Number.isFinite(value) || value === 0) return { key: 'flat', symbol: '→', label: 'flat' };
  return value > 0 ? { key: 'up', symbol: '↑', label: 'up' } : { key: 'down', symbol: '↓', label: 'down' };
}

export function absoluteMarketChange(quote) {
  const price = Number(quote?.price);
  const previous = Number(quote?.previousClose);
  return Number.isFinite(price) && Number.isFinite(previous) ? price - previous : null;
}

export function marketSeriesStats(points = []) {
  const normalized = points
    .map((point, index) => ({
      index,
      time: typeof point?.time === 'string' ? point.time : '',
      value: Number(point?.value ?? point),
    }))
    .filter((point) => Number.isFinite(point.value));
  if (!normalized.length) return null;
  let high = normalized[0];
  let low = normalized[0];
  for (const point of normalized.slice(1)) {
    if (point.value > high.value) high = point;
    if (point.value < low.value) low = point;
  }
  return {
    high: { time: high.time, value: high.value, index: high.index },
    low: { time: low.time, value: low.value, index: low.index },
    first: normalized[0],
    last: normalized.at(-1),
    count: normalized.length,
  };
}

export function marketRefreshIntervalMs() {
  return 30_000;
}
