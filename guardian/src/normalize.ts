const PAYMENT_PREFIXES = [
  /^paypal\s*\*?/i, /^pp\s*\*?/i, /^sq\s*\*?/i, /^square\s*\*?/i, /^stripe\s*\*?/i,
  /^google\s*\*?/i, /^apple\.com\/bill\s*/i, /^pos\s+/i, /^upi[-\s]+/i,
];

const DESCRIPTOR_NOISE = [
  /\b(?:payment|purchase|debit|credit|card|online|intl|international|recurring|subscription)\b/gi,
  /\b(?:www\.)?[a-z0-9.-]+\.(?:com|net|org|io|ai|co|in)\b/gi,
  /\b(?:ref|txn|tx|order|invoice)[#:\s-]*[a-z0-9-]+\b/gi,
  /\b\d{4,}\b/g,
];

export function normalizeMerchantDescriptor(input: string): string {
  let value = String(input || '').normalize('NFKC').trim();
  for (const prefix of PAYMENT_PREFIXES) value = value.replace(prefix, '');
  for (const noise of DESCRIPTOR_NOISE) value = value.replace(noise, ' ');
  value = value
    .replace(/[★*•|_/\\]+/g, ' ')
    .replace(/\b(?:ltd|limited|llc|inc|incorporated|pvt|private|corp|corporation)\b/gi, ' ')
    .replace(/[^\p{L}\p{N}&.+ -]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return value.slice(0, 160).toUpperCase();
}

export function merchantKey(input: string): string {
  return normalizeMerchantDescriptor(input).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120) || 'unknown';
}

export function displayMerchant(normalized: string): string {
  if (!normalized) return 'Unknown merchant';
  return normalized.toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase());
}
