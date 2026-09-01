import { useMemo } from 'react';
import { useUiStore } from '@/stores/uiStore';
import { convertCurrency, formatCurrency, safeRate } from '@/lib/currencyEngine.js';
import { formatMinorForDisplay, majorToMinor, minorToMajor } from '@/lib/money';

export function useMoney() {
  const currency = useUiStore((state) => state.displayCurrency);
  const rates = useUiStore((state) => state.fx.rates);
  const fx = useUiStore((state) => state.fx);

  return useMemo(() => ({
    currency,
    rates,
    fx,
    rate: safeRate(rates, currency),
    formatMinor: (amountMinor: number, sourceCurrency = 'USD') => formatMinorForDisplay(amountMinor, sourceCurrency, currency, rates),
    formatMinorNative: (amountMinor: number, sourceCurrency = 'USD') => formatCurrency(minorToMajor(amountMinor, sourceCurrency), sourceCurrency),
    formatMajor: (amountMajor: number, code = currency) => formatCurrency(amountMajor, code),
    convertMajor: (amountMajor: number, from: string, to = currency) => convertCurrency(amountMajor, from, to, rates),
    majorToMinor: (amountMajor: number, code: string) => majorToMinor(amountMajor, code),
    minorToMajor: (amountMinor: number, code: string) => minorToMajor(amountMinor, code),
  }), [currency, rates, fx]);
}
