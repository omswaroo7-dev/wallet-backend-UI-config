import test from 'node:test';
import assert from 'node:assert/strict';
import { addCalendarDuration, assertWithinTenYears, DURATION_PRESETS, tenYearMaximumEndDate } from '../src/autopay/duration.js';
import { validateFontBuffer } from '../electron/font-manager.mjs';
import { marketDirection, marketRefreshIntervalMs, marketSeriesStats } from '../src/lib/marketPresentation.js';
import { computeNextDue, validateAutopayRule } from '../runtime/autopay-scheduler.mjs';

const fake = (sig) => { const buffer = Buffer.alloc(128); Buffer.from(sig, 'binary').copy(buffer); return buffer; };
const baseRule = (overrides = {}) => ({
  id: 'rule_duration_test', walletId: 'wallet_A', recipientId: 'recipient_1', recipientDisplayName: 'Alex', amountMinor: 1000, currency: 'INR',
  frequency: { kind: 'monthly', day: 29, missingDayPolicy: 'last_day' }, startDate: '2024-02-29', endDate: '2025-02-28',
  duration: { value: 1, unit: 'years', label: '1 year', presetId: '1-year' }, paymentTime: '09:00', timezone: 'Asia/Kolkata',
  purpose: 'Custom', autopayAuthorizationId: 'auth_1234567890123456', status: 'active', failureCount: 0, history: [],
  createdAt: '2024-02-01T00:00:00.000Z', updatedAt: '2024-02-01T00:00:00.000Z', ...overrides,
});

test('month-end policy clamps Jan 31 + one month', () => assert.equal(addCalendarDuration('2024-01-31', 1, 'months'), '2024-02-29'));
test('leap year clamps Feb 29 + one year', () => assert.equal(addCalendarDuration('2024-02-29', 1, 'years'), '2025-02-28'));
test('custom 37 days uses calendar arithmetic', () => assert.equal(addCalendarDuration('2026-08-30', 37, 'days'), '2026-10-06'));
test('requested AutoPay duration presets calculate concrete end dates', () => {
  const ids = new Set(DURATION_PRESETS.map((item) => item.id));
  for (const expected of ['1-day','1-week','5-weeks','1-month','2-months','1-year','5-years','10-years']) assert.equal(ids.has(expected), true, expected);
  for (const preset of DURATION_PRESETS) assert.match(addCalendarDuration('2026-08-30', preset.value, preset.unit), /^\d{4}-\d{2}-\d{2}$/);
});
test('ten-year maximum accepts boundary and rejects eleven years', () => {
  assert.equal(tenYearMaximumEndDate('2024-02-29'), '2034-02-28');
  assert.equal(assertWithinTenYears('2024-02-29', '2034-02-28'), '2034-02-28');
  assert.throws(() => addCalendarDuration('2026-08-30', 11, 'years'), /10 years/);
  assert.throws(() => assertWithinTenYears('2026-08-30', '2036-08-31'), /10 years/);
});
test('AutoPay duration rejects zero, negative, fractional, invalid unit and invalid date', () => {
  assert.throws(() => addCalendarDuration('2026-08-30', 0, 'days'), /positive whole number/);
  assert.throws(() => addCalendarDuration('2026-08-30', -1, 'weeks'), /positive whole number/);
  assert.throws(() => addCalendarDuration('2026-08-30', 1.5, 'months'), /positive whole number/);
  assert.throws(() => addCalendarDuration('2026-08-30', 1, 'decades'), /valid AutoPay duration unit/);
  assert.throws(() => addCalendarDuration('2026-02-30', 1, 'days'), /valid AutoPay start date/);
});
test('host requires concrete end date whenever duration metadata exists', () => {
  assert.throws(() => validateAutopayRule(baseRule({ endDate: undefined })), /concrete end date/);
  assert.doesNotThrow(() => validateAutopayRule(baseRule()));
});
test('DST conversion preserves requested local weekly time', () => {
  const rule = validateAutopayRule(baseRule({
    startDate: '2026-03-01', endDate: '2026-05-01', duration: { value: 2, unit: 'months' },
    frequency: { kind: 'weekly', weekday: 0 }, paymentTime: '09:00', timezone: 'America/New_York',
  }));
  const before = computeNextDue(rule, new Date('2026-03-07T12:00:00.000Z'));
  const after = computeNextDue(rule, new Date('2026-03-14T12:00:00.000Z'));
  const fmt = (iso) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  assert.equal(fmt(before), '09:00');
  assert.equal(fmt(after), '09:00');
});
test('font validator accepts WOFF2, WOFF, TTF and OTF matching signatures', () => {
  assert.equal(validateFontBuffer(fake('wOF2'), '.woff2').kind, 'woff2');
  assert.equal(validateFontBuffer(fake('wOFF'), '.woff').kind, 'woff');
  assert.equal(validateFontBuffer(fake('\u0000\u0001\u0000\u0000'), '.ttf').kind, 'ttf');
  assert.equal(validateFontBuffer(fake('OTTO'), '.otf').kind, 'otf');
});
test('font validator rejects mismatched or unsafe extension', () => {
  assert.throws(() => validateFontBuffer(fake('wOF2'), '.ttf'), /signature/);
  assert.throws(() => validateFontBuffer(fake('wOF2'), '.exe'), /Unsupported/);
});
test('market direction is deterministic and accessible', () => {
  assert.equal(marketDirection(1).symbol, '↑');
  assert.equal(marketDirection(-1).symbol, '↓');
  assert.equal(marketDirection(0).symbol, '→');
});
test('market series exposes deterministic peak and trough', () => {
  const stats = marketSeriesStats([{time:'a',value:10},{time:'b',value:14},{time:'c',value:8},{time:'d',value:11}]);
  assert.equal(stats.high.value, 14); assert.equal(stats.high.time, 'b'); assert.equal(stats.high.index, 1);
  assert.equal(stats.low.value, 8); assert.equal(stats.low.time, 'c'); assert.equal(stats.low.index, 2);
});
test('market refresh cadence is bounded', () => assert.equal(marketRefreshIntervalMs(), 30000));
