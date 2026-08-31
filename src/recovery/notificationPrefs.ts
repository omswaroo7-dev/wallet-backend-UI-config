export interface RecoveryNotificationPreferences { quietHoursEnabled: boolean; quietStart: string; quietEnd: string; }
const KEY = 'wallet-recovery-notification-prefs-v1';
const defaults: RecoveryNotificationPreferences = { quietHoursEnabled: false, quietStart: '22:00', quietEnd: '07:00' };
const validTime = (value: unknown): value is string => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
export function loadRecoveryNotificationPreferences(): RecoveryNotificationPreferences {
  try { const raw = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<RecoveryNotificationPreferences>; return { quietHoursEnabled: raw.quietHoursEnabled === true, quietStart: validTime(raw.quietStart) ? raw.quietStart : defaults.quietStart, quietEnd: validTime(raw.quietEnd) ? raw.quietEnd : defaults.quietEnd }; }
  catch { return defaults; }
}
export function saveRecoveryNotificationPreferences(input: RecoveryNotificationPreferences): RecoveryNotificationPreferences {
  const safe = { quietHoursEnabled: input.quietHoursEnabled === true, quietStart: validTime(input.quietStart) ? input.quietStart : defaults.quietStart, quietEnd: validTime(input.quietEnd) ? input.quietEnd : defaults.quietEnd }; localStorage.setItem(KEY, JSON.stringify(safe)); return safe;
}
