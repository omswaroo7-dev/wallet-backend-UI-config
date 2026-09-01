import type { CurrencyCode } from '@/api/types';
import { convertCurrency, formatCurrency } from '@/lib/currencyEngine.js';

export function assertMinorUnits(value: number): number {
  if (!Number.isSafeInteger(value)) throw new TypeError('Money minor units must be a safe integer.');
  return value;
}

export function currencyFractionDigits(currency: string): number {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

export function minorToMajor(amountMinor: number, currency: string): number {
  const digits = currencyFractionDigits(currency);
  return assertMinorUnits(amountMinor) / (10 ** digits);
}

export function majorToMinor(amountMajor: number, currency: string): number {
  if (!Number.isFinite(amountMajor)) throw new TypeError('Money amount must be finite.');
  const digits = currencyFractionDigits(currency);
  const minor = Math.round(amountMajor * (10 ** digits));
  return assertMinorUnits(minor);
}

export function convertMinorForDisplay(amountMinor: number, sourceCurrency: string, displayCurrency: string, rates: Record<string, number>): { amountMajor: number | null; currency: string } {
  const sourceMajor = minorToMajor(amountMinor, sourceCurrency);
  if (sourceCurrency === displayCurrency) return { amountMajor: sourceMajor, currency: displayCurrency };
  const converted = convertCurrency(sourceMajor, sourceCurrency, displayCurrency, rates);
  return { amountMajor: converted, currency: displayCurrency };
}

export function formatMinorForDisplay(amountMinor: number, sourceCurrency: CurrencyCode | string, displayCurrency: string, rates: Record<string, number>): string {
  const converted = convertMinorForDisplay(amountMinor, sourceCurrency, displayCurrency, rates);
  if (converted.amountMajor === null) return `${displayCurrency} —`;
  return formatCurrency(converted.amountMajor, displayCurrency);
}
