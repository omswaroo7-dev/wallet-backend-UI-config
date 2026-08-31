import assert from 'node:assert/strict';
import test from 'node:test';
import { selectArchivePrompt } from '../src/archive/monthlyDate.ts';

test('near month end prompts once for current calendar month', () => {
  const now = new Date(2026, 7, 29, 12); const result = selectArchivePrompt(now, { lastSeenPeriod: '2026-08', decisions: {} });
  assert.deepEqual(result?.period, { year: 2026, month: 8 }); assert.equal(result?.missedTransition, false);
  assert.equal(selectArchivePrompt(now, { lastSeenPeriod: '2026-08', decisions: { '2026-08': 'dismissed' } }), null);
});

test('closed-app month transition detects the completed previous month', () => {
  const now = new Date(2026, 8, 3, 9); const result = selectArchivePrompt(now, { lastSeenPeriod: '2026-08', decisions: {} });
  assert.deepEqual(result?.period, { year: 2026, month: 8 }); assert.equal(result?.missedTransition, true); assert.equal(result?.pendingPeriod, '2026-08');
});

test('remind-later snooze prevents spam but pending month survives', () => {
  const now = new Date(2026, 8, 3, 9); const future = new Date(now.getTime() + 86_400_000).toISOString();
  assert.equal(selectArchivePrompt(now, { lastSeenPeriod: '2026-09', pendingPeriod: '2026-08', decisions: {}, snoozeUntil: { '2026-08': future } }), null);
  const after = new Date(2026, 8, 5, 9); const result = selectArchivePrompt(after, { lastSeenPeriod: '2026-09', pendingPeriod: '2026-08', decisions: {}, snoozeUntil: { '2026-08': future } });
  assert.deepEqual(result?.period, { year: 2026, month: 8 }); assert.equal(result?.missedTransition, true);
});
