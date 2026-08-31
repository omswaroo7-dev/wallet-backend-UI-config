export interface QrPaymentData { raw: string; scheme: string; recipientAddress?: string; recipientName?: string; amount?: number; currency?: string; merchantReference?: string; dynamic: boolean | null; }
export interface QrComparison { amountMismatch: boolean; recipientMismatch: boolean; malformed: boolean; }

const clean = (value: string | null, max: number) => value ? value.trim().slice(0, max) : undefined;

export function decodePaymentQr(raw: string): QrPaymentData {
  const input = raw.trim();
  if (!input || input.length > 4096) throw new Error('QR payment data is empty or too large.');
  let url: URL; try { url = new URL(input); } catch { throw new Error('QR payment data is malformed.'); }
  if (!['upi:','walletpay:'].includes(url.protocol)) throw new Error('This QR payment scheme is not supported by WALLET.');
  const amountRaw = url.searchParams.get('am'); const parsedAmount = amountRaw === null ? undefined : Number(amountRaw);
  if (parsedAmount !== undefined && (!Number.isFinite(parsedAmount) || parsedAmount < 0 || parsedAmount > 1_000_000_000)) throw new Error('QR amount is invalid.');
  const mode = clean(url.searchParams.get('mode'), 32); const transactionRef = clean(url.searchParams.get('tr'), 160);
  return { raw: input, scheme: url.protocol.slice(0,-1).toUpperCase(), recipientAddress: clean(url.searchParams.get('pa'), 320), recipientName: clean(url.searchParams.get('pn'), 200), amount: parsedAmount, currency: clean(url.searchParams.get('cu'), 3)?.toUpperCase(), merchantReference: transactionRef, dynamic: mode === '02' || Boolean(transactionRef) ? true : mode === '01' ? false : null };
}

export function compareQr(data: QrPaymentData | null, enteredAmount: number | null, resolvedPaymentAddress?: string): QrComparison {
  if (!data) return { amountMismatch: false, recipientMismatch: false, malformed: false };
  const amountMismatch = data.amount !== undefined && enteredAmount !== null && Math.abs(data.amount - enteredAmount) > 0.000001;
  const recipientMismatch = Boolean(data.recipientAddress && resolvedPaymentAddress && data.recipientAddress.trim().toLowerCase() !== resolvedPaymentAddress.trim().toLowerCase());
  return { amountMismatch, recipientMismatch, malformed: false };
}
