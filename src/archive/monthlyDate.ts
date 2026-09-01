export interface CalendarPeriod { year: number; month: number; }
export interface ArchiveDecisionState { lastSeenPeriod?: string; pendingPeriod?: string; decisions: Record<string, 'created' | 'dismissed'>; snoozeUntil?: Record<string, string>; }
export interface ArchivePromptDecision { period: CalendarPeriod; missedTransition: boolean; pendingPeriod?: string; }

export function periodKey(period: CalendarPeriod): string { return `${period.year}-${String(period.month).padStart(2, '0')}`; }
export function periodFromKey(key: string): CalendarPeriod | null { const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(key); return match ? { year: Number(match[1]), month: Number(match[2]) } : null; }
export function currentCalendarPeriod(now = new Date()): CalendarPeriod { return { year: now.getFullYear(), month: now.getMonth() + 1 }; }
export function previousCalendarPeriod(period: CalendarPeriod): CalendarPeriod { return period.month === 1 ? { year: period.year - 1, month: 12 } : { year: period.year, month: period.month - 1 }; }
export function daysRemainingInMonth(now = new Date()): number { const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999); return Math.ceil((end.getTime() - now.getTime()) / 86_400_000); }

export function selectArchivePrompt(now: Date, state: ArchiveDecisionState): ArchivePromptDecision | null {
  const current = currentCalendarPeriod(now); const currentKey = periodKey(current);
  const pending = state.pendingPeriod ? periodFromKey(state.pendingPeriod) : null;
  const seen = state.lastSeenPeriod ? periodFromKey(state.lastSeenPeriod) : null;
  let candidate = pending || current; let missedTransition = Boolean(pending); let nextPendingPeriod = state.pendingPeriod;
  if (!pending && seen && state.lastSeenPeriod !== currentKey) { candidate = previousCalendarPeriod(current); missedTransition = true; nextPendingPeriod = periodKey(candidate); }
  const key = periodKey(candidate);
  if (state.decisions[key]) return null;
  const snooze = state.snoozeUntil?.[key]; if (snooze && Date.parse(snooze) > now.getTime()) return null;
  if (missedTransition) return { period: candidate, missedTransition: true, pendingPeriod: nextPendingPeriod };
  return daysRemainingInMonth(now) <= 3 ? { period: current, missedTransition: false } : null;
}
