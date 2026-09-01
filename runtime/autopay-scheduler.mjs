import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const AUTOPAY_SCHEMA_VERSION = 1;
export const AUTOPAY_STATUSES = new Set(['active','paused','waiting','due','processing','completed','failed','needs_attention','expired']);
export const OCCURRENCE_STATUSES = new Set(['scheduled','processing','completed','failed','missed','skipped','needs_attention']);
const MAX_TIMER_MS = 6 * 60 * 60 * 1000;
const PROCESSING_RECONCILE_MS = 5 * 60 * 1000;
const ON_TIME_GRACE_MS = 5 * 60 * 1000;
const MAX_HISTORY = 120;

const defaultSettings = Object.freeze({
  backgroundEnabled: false,
  startWithWindows: false,
  autopayEnabled: true,
  preDebitNotifications: true,
  preDebit24h: true,
  preDebit1h: true,
  backgroundMarketMonitoring: false,
  guardianMonitoring: false,
  maximumPerAutopayMinor: null,
  maximumMonthlyAutopayMinor: null,
  safetyLimitCurrency: null,
  pauseOnInsufficientBalance: true,
  pauseAfterFailures: 2,
});

function atomicWriteJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(temp, file);
}

function safeId(value, label = 'identifier') {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._:-]{1,256}$/.test(value)) throw new Error(`Invalid ${label}.`);
  return value;
}

function safeText(value, label, max = 320) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001F]/.test(value)) throw new Error(`Invalid ${label}.`);
  return value.trim();
}

function safeOptionalText(value, label, max = 320) {
  if (value === undefined || value === null || value === '') return undefined;
  return safeText(value, label, max);
}

function formatScheduledAmount(amountMinor, currency) {
  try {
    const formatter = new Intl.NumberFormat(undefined, { style:'currency', currency });
    const digits = formatter.resolvedOptions().maximumFractionDigits;
    return formatter.format(amountMinor / (10 ** digits));
  } catch { return `${currency} scheduled payment`; }
}

function safeCurrency(value) {
  const code = String(value || '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) throw new Error('Invalid currency.');
  return code;
}

function safeIso(value, label) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error(`Invalid ${label}.`);
  return new Date(value).toISOString();
}

function safeDateOnly(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`Invalid ${label}.`);
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new Error(`Invalid ${label}.`);
  return value;
}

function safeTime(value) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error('Invalid payment time.');
  return value;
}

function validateTimezone(value) {
  const tz = safeText(value, 'timezone', 120);
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date()); }
  catch { throw new Error('Invalid timezone.'); }
  return tz;
}

function containsForbiddenSecretKeys(value) {
  if (!value || typeof value !== 'object') return false;
  for (const [key, child] of Object.entries(value)) {
    if (/^(?:pin|password|otp|cvv|cvc|cardSecurityCode|accessToken|refreshToken|apiKey|secret)$/i.test(key)) return true;
    if (containsForbiddenSecretKeys(child)) return true;
  }
  return false;
}

export function validateAutopayRule(input, { requireAuthorization = true } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('AutoPay rule must be an object.');
  if (containsForbiddenSecretKeys(input)) throw new Error('AutoPay rules cannot contain authentication secrets.');
  const frequency = input.frequency || {};
  const kind = frequency.kind;
  let safeFrequency;
  if (kind === 'weekly') {
    const weekday = Number(frequency.weekday);
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw new Error('Invalid weekly payment day.');
    safeFrequency = { kind: 'weekly', weekday };
  } else if (kind === 'monthly') {
    const day = Number(frequency.day);
    if (!Number.isInteger(day) || day < 1 || day > 31) throw new Error('Invalid monthly payment day.');
    const missingDayPolicy = frequency.missingDayPolicy === 'skip' ? 'skip' : 'last_day';
    safeFrequency = { kind: 'monthly', day, missingDayPolicy };
  } else throw new Error('AutoPay supports weekly or monthly schedules.');

  const amountMinor = Number(input.amountMinor);
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) throw new Error('AutoPay amount must use positive integer minor units.');
  const startDate = safeDateOnly(input.startDate, 'start date');
  const endDate = input.endDate ? safeDateOnly(input.endDate, 'end date') : undefined;
  if (endDate && endDate < startDate) throw new Error('End date cannot precede start date.');
  const [startYear,startMonth,startDay] = startDate.split('-').map(Number);
  const maxYear = startYear + 10;
  const maxDay = Math.min(startDay, new Date(Date.UTC(maxYear, startMonth, 0)).getUTCDate());
  const maxEnd = `${maxYear}-${String(startMonth).padStart(2,'0')}-${String(maxDay).padStart(2,'0')}`;
  if (endDate && endDate > maxEnd) throw new Error('AutoPay duration cannot exceed 10 years.');
  let duration;
  if (input.duration !== undefined) {
    if (!endDate) throw new Error('AutoPay duration metadata requires a concrete end date.');
    const value = Number(input.duration?.value); const unit = String(input.duration?.unit || '');
    if (!Number.isInteger(value) || value <= 0 || !['days','weeks','months','years'].includes(unit)) throw new Error('AutoPay duration metadata is invalid.');
    if ((unit === 'years' && value > 10) || (unit === 'months' && value > 120) || (unit === 'weeks' && value > 522) || (unit === 'days' && value > 3663)) throw new Error('AutoPay duration cannot exceed 10 years.');
    duration = { value, unit, label: safeOptionalText(input.duration?.label,'duration label',80), presetId: safeOptionalText(input.duration?.presetId,'duration preset identifier',80) };
  }
  const authorizationId = safeOptionalText(input.autopayAuthorizationId, 'AutoPay authorization reference', 512);
  if (requireAuthorization && !authorizationId) throw new Error('A backend-issued AutoPay authorization reference is required.');
  const status = AUTOPAY_STATUSES.has(input.status) ? input.status : 'active';
  const now = new Date().toISOString();
  return {
    id: safeId(input.id, 'rule identifier'),
    walletId: safeId(input.walletId, 'wallet identifier'),
    recipientId: safeId(input.recipientId, 'recipient identifier'),
    recipientDisplayName: safeText(input.recipientDisplayName, 'recipient display name', 160),
    recipientMaskedIdentifier: safeOptionalText(input.recipientMaskedIdentifier, 'recipient masked identifier', 200),
    amountMinor,
    currency: safeCurrency(input.currency),
    frequency: safeFrequency,
    startDate,
    endDate,
    paymentTime: safeTime(input.paymentTime || '09:00'),
    timezone: validateTimezone(input.timezone || 'UTC'),
    paymentSourceId: safeOptionalText(input.paymentSourceId, 'payment source identifier', 256),
    paymentSourceLabel: safeOptionalText(input.paymentSourceLabel, 'payment source label', 200),
    purpose: safeOptionalText(input.purpose, 'purpose', 160) || 'Custom',
    description: safeOptionalText(input.description, 'description', 500),
    autopayAuthorizationId: authorizationId,
    authorizationExpiresAt: input.authorizationExpiresAt ? safeIso(input.authorizationExpiresAt, 'authorization expiry') : undefined,
    status,
    nextDueAt: input.nextDueAt ? safeIso(input.nextDueAt, 'next due time') : undefined,
    failureCount: Number.isInteger(input.failureCount) && input.failureCount >= 0 ? Math.min(input.failureCount, 1000) : 0,
    lastFailureReason: safeOptionalText(input.lastFailureReason, 'failure reason', 500),
    history: Array.isArray(input.history) ? input.history.slice(-MAX_HISTORY).map(validateOccurrence) : [],
    createdAt: input.createdAt ? safeIso(input.createdAt, 'created time') : now,
    updatedAt: input.updatedAt ? safeIso(input.updatedAt, 'updated time') : now,
  };
}

function validateOccurrence(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid AutoPay occurrence.');
  const status = OCCURRENCE_STATUSES.has(input.status) ? input.status : 'needs_attention';
  return {
    id: safeId(input.id, 'occurrence identifier'),
    scheduledFor: safeIso(input.scheduledFor, 'occurrence time'),
    idempotencyKey: safeText(input.idempotencyKey, 'idempotency key', 128),
    status,
    transactionId: safeOptionalText(input.transactionId, 'transaction identifier', 256),
    failureReason: safeOptionalText(input.failureReason, 'failure reason', 500),
    serverStatus: safeOptionalText(input.serverStatus, 'server status', 120),
    updatedAt: input.updatedAt ? safeIso(input.updatedAt, 'occurrence update time') : new Date().toISOString(),
  };
}

export function occurrenceIdentity(ruleId, scheduledFor) {
  safeId(ruleId, 'rule identifier');
  const iso = safeIso(scheduledFor, 'scheduled occurrence');
  const digest = crypto.createHash('sha256').update(`${ruleId}|${iso}`).digest('hex').slice(0, 32);
  return { id: `${ruleId}:${digest}`, idempotencyKey: `autopay_${digest}` };
}

function daysInMonth(year, month) { return new Date(Date.UTC(year, month, 0)).getUTCDate(); }
function addDays(dateParts, amount) {
  const d = new Date(Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day + amount));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}
function compareDate(a, b) { return a.year !== b.year ? a.year - b.year : a.month !== b.month ? a.month - b.month : a.day - b.day; }
function parseDateParts(text) { const [year, month, day] = text.split('-').map(Number); return { year, month, day }; }

function zonedParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23' }).formatToParts(date);
  const out = {};
  for (const part of parts) if (part.type !== 'literal') out[part.type] = Number(part.value);
  return { year: out.year, month: out.month, day: out.day, hour: out.hour, minute: out.minute, second: out.second };
}

function localToUtc(parts, timeZone) {
  const target = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0, 0);
  let guess = target;
  for (let i = 0; i < 3; i += 1) {
    const seen = zonedParts(new Date(guess), timeZone);
    const seenAsUtc = Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute, seen.second || 0);
    guess -= seenAsUtc - target;
  }
  return new Date(guess);
}

export function computeNextDue(ruleInput, after = new Date()) {
  const rule = validateAutopayRule(ruleInput, { requireAuthorization: false });
  if (rule.status === 'paused' || rule.status === 'expired') return null;
  const start = parseDateParts(rule.startDate);
  const end = rule.endDate ? parseDateParts(rule.endDate) : null;
  const [hour, minute] = rule.paymentTime.split(':').map(Number);
  const afterLocal = zonedParts(after, rule.timezone);
  let cursor = compareDate(afterLocal, start) < 0 ? start : { year: afterLocal.year, month: afterLocal.month, day: afterLocal.day };

  for (let attempts = 0; attempts < 800; attempts += 1) {
    if (end && compareDate(cursor, end) > 0) return null;
    let candidate = null;
    if (rule.frequency.kind === 'weekly') {
      const weekday = new Date(Date.UTC(cursor.year, cursor.month - 1, cursor.day)).getUTCDay();
      const add = (rule.frequency.weekday - weekday + 7) % 7;
      candidate = addDays(cursor, add);
    } else {
      const dim = daysInMonth(cursor.year, cursor.month);
      if (rule.frequency.day <= dim) candidate = { year: cursor.year, month: cursor.month, day: rule.frequency.day };
      else if (rule.frequency.missingDayPolicy === 'last_day') candidate = { year: cursor.year, month: cursor.month, day: dim };
      if (!candidate || compareDate(candidate, cursor) < 0) {
        const nextMonth = cursor.month === 12 ? { year: cursor.year + 1, month: 1, day: 1 } : { year: cursor.year, month: cursor.month + 1, day: 1 };
        cursor = nextMonth; continue;
      }
    }
    if (compareDate(candidate, start) < 0) { cursor = addDays(candidate, 1); continue; }
    if (end && compareDate(candidate, end) > 0) return null;
    const instant = localToUtc({ ...candidate, hour, minute }, rule.timezone);
    if (instant.getTime() > after.getTime()) return instant.toISOString();
    cursor = addDays(candidate, 1);
  }
  throw new Error('Unable to calculate next AutoPay occurrence.');
}

export class AutoPayStore {
  constructor(file) { this.file = file; this.state = null; }
  load() {
    if (this.state) return this.state;
    let parsed = null;
    try { parsed = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch {}
    const rules = Array.isArray(parsed?.rules) ? parsed.rules.map((rule) => validateAutopayRule(rule, { requireAuthorization: false })) : [];
    this.state = { schemaVersion: AUTOPAY_SCHEMA_VERSION, settings: { ...defaultSettings, ...(parsed?.settings || {}) }, rules, notifications: Array.isArray(parsed?.notifications) ? parsed.notifications.slice(-200) : [] };
    return this.state;
  }
  save() { atomicWriteJson(this.file, this.load()); }
  settings() { return { ...this.load().settings }; }
  updateSettings(patch) {
    const allowed = new Set(Object.keys(defaultSettings));
    const next = { ...this.load().settings };
    for (const [key, value] of Object.entries(patch || {})) {
      if (!allowed.has(key)) continue;
      if (['maximumPerAutopayMinor','maximumMonthlyAutopayMinor'].includes(key)) next[key] = value === null ? null : Number.isSafeInteger(value) && value > 0 ? value : next[key];
      else if (key === 'safetyLimitCurrency') next[key] = value === null ? null : /^[A-Z]{3}$/.test(String(value)) ? String(value) : next[key];
      else if (key === 'pauseAfterFailures') next[key] = Number.isInteger(value) && value >= 1 && value <= 10 ? value : next[key];
      else next[key] = value === true;
    }
    if (patch?.backgroundEnabled === false) next.startWithWindows = false;
    this.load().settings = next; this.save(); return { ...next };
  }
  list(walletId) { const id = safeId(walletId, 'wallet identifier'); return this.load().rules.filter((rule) => rule.walletId === id).map((rule) => structuredClone(rule)); }
  get(walletId, ruleId) { const id = safeId(walletId, 'wallet identifier'); const rid = safeId(ruleId, 'rule identifier'); const rule = this.load().rules.find((item) => item.walletId === id && item.id === rid); return rule ? structuredClone(rule) : null; }
  upsert(ruleInput) {
    const rule = validateAutopayRule(ruleInput);
    if (!rule.nextDueAt && rule.status === 'active') rule.nextDueAt = computeNextDue(rule, new Date(Date.now() - 1000));
    const state = this.load(); const index = state.rules.findIndex((item) => item.walletId === rule.walletId && item.id === rule.id);
    rule.updatedAt = new Date().toISOString();
    if (index >= 0) { rule.createdAt = state.rules[index].createdAt; state.rules[index] = rule; } else state.rules.push(rule);
    this.save(); return structuredClone(rule);
  }
  patch(walletId, ruleId, patch) {
    const current = this.get(walletId, ruleId); if (!current) throw new Error('AutoPay rule not found.');
    return this.upsert({ ...current, ...patch, id: current.id, walletId: current.walletId });
  }
  remove(walletId, ruleId) { const id = safeId(walletId,'wallet identifier'); const rid = safeId(ruleId,'rule identifier'); const state = this.load(); const before = state.rules.length; state.rules = state.rules.filter((item) => !(item.walletId === id && item.id === rid)); if (state.rules.length !== before) this.save(); return state.rules.length !== before; }
  recordOccurrence(walletId, ruleId, occurrenceInput) {
    const current = this.get(walletId, ruleId); if (!current) throw new Error('AutoPay rule not found.');
    const occurrence = validateOccurrence(occurrenceInput); const history = current.history.filter((item) => item.id !== occurrence.id); history.push(occurrence);
    const failureCount = occurrence.status === 'failed' ? current.failureCount + 1 : occurrence.status === 'completed' ? 0 : current.failureCount;
    return this.upsert({ ...current, history: history.slice(-MAX_HISTORY), failureCount, lastFailureReason: occurrence.status === 'failed' ? occurrence.failureReason : current.lastFailureReason });
  }
  addNotification(notification) {
    const state = this.load();
    if (!notification?.id || state.notifications.some((item) => item.id === notification.id)) return false;
    state.notifications.push({ id: safeText(notification.id,'notification identifier',256), walletId: safeId(notification.walletId,'wallet identifier'), type: safeText(notification.type,'notification type',80), title: safeText(notification.title,'notification title',160), body: safeText(notification.body,'notification body',500), createdAt: new Date().toISOString(), read: false, ruleId: safeOptionalText(notification.ruleId,'rule identifier',256) });
    state.notifications = state.notifications.slice(-200); this.save(); return true;
  }
  notifications(walletId) { const id = safeId(walletId,'wallet identifier'); return this.load().notifications.filter((item) => item.walletId === id).map((item) => ({ ...item })); }
}

export class AutoPayScheduler {
  constructor({ store, executeOccurrence, notify = () => {}, now = () => new Date(), onStateChanged = () => {} }) {
    this.store = store; this.executeOccurrence = executeOccurrence; this.notify = notify; this.now = now; this.onStateChanged = onStateChanged; this.timer = null; this.running = false;
  }
  start() { this.running = true; void this.evaluate('start'); }
  stop() { this.running = false; if (this.timer) clearTimeout(this.timer); this.timer = null; }
  scheduleWake() {
    if (!this.running) return;
    if (this.timer) clearTimeout(this.timer);
    const now = this.now().getTime();
    const allRules = this.store.load().rules;
    const dueTimes = allRules.filter((rule) => rule.status === 'active' && rule.nextDueAt).map((rule) => Date.parse(rule.nextDueAt)).filter(Number.isFinite);
    if (allRules.some((rule) => rule.status === 'processing')) dueTimes.push(now + PROCESSING_RECONCILE_MS);
    const nearest = dueTimes.length ? Math.min(...dueTimes) : now + MAX_TIMER_MS;
    const delay = Math.max(1000, Math.min(MAX_TIMER_MS, nearest - now));
    this.timer = setTimeout(() => void this.evaluate('timer'), delay); this.timer.unref?.();
  }
  async evaluate(reason = 'manual') {
    if (!this.running && reason !== 'manual') return;
    const now = this.now(); const settings = this.store.settings();
    if (!settings.autopayEnabled) { this.scheduleWake(); return; }
    for (const snapshot of [...this.store.load().rules]) {
      if (!['active','needs_attention','processing'].includes(snapshot.status)) continue;
      let rule = this.store.get(snapshot.walletId, snapshot.id); if (!rule) continue;
      if (rule.status === 'needs_attention' || rule.status === 'processing') {
        const unresolved = [...rule.history].reverse().find((item) => ['processing','needs_attention'].includes(item.status));
        if (unresolved) await this.executeAndRecord(rule, { id: unresolved.id, idempotencyKey: unresolved.idempotencyKey }, unresolved.scheduledFor, { reconcileOnly: true });
        continue;
      }
      if (rule.authorizationExpiresAt && Date.parse(rule.authorizationExpiresAt) <= now.getTime()) {
        this.store.patch(rule.walletId, rule.id, { status: 'needs_attention', lastFailureReason: 'AutoPay authorization expired.' });
        this.emitNotice(rule, 'authorization_expired', 'AutoPay authorization requires renewal', `${rule.recipientDisplayName} · ${rule.currency} AutoPay authorization expired.`); continue;
      }
      if (!rule.nextDueAt) {
        const next = computeNextDue(rule, new Date(now.getTime() - 1000));
        if (!next) { this.store.patch(rule.walletId, rule.id, { status: 'expired' }); continue; }
        rule = this.store.patch(rule.walletId, rule.id, { nextDueAt: next });
      }
      const dueMs = Date.parse(rule.nextDueAt); const until = dueMs - now.getTime();
      if (settings.preDebitNotifications && until > 0) {
        if (settings.preDebit24h && until <= 24*60*60*1000 && until > 23*60*60*1000) this.emitNotice(rule,'predebit_24h','AutoPay tomorrow',`${rule.recipientDisplayName} · ${formatScheduledAmount(rule.amountMinor, rule.currency)} is due tomorrow.`);
        if (settings.preDebit1h && until <= 60*60*1000 && until > 50*60*1000) this.emitNotice(rule,'predebit_1h','AutoPay in about 1 hour',`${rule.recipientDisplayName} · ${formatScheduledAmount(rule.amountMinor, rule.currency)} is due in about one hour.`);
      }
      if (until > 0) continue;
      const identity = occurrenceIdentity(rule.id, rule.nextDueAt);
      const previous = rule.history.find((item) => item.id === identity.id);
      if (previous) {
        if (['processing','needs_attention'].includes(previous.status)) await this.executeAndRecord(rule, identity, rule.nextDueAt, { reconcileOnly: true });
        continue;
      }
      if (now.getTime() - dueMs > ON_TIME_GRACE_MS) {
        this.store.recordOccurrence(rule.walletId, rule.id, { ...identity, scheduledFor: rule.nextDueAt, status: 'missed', failureReason: 'Device or WALLET background service was unavailable at the scheduled time.' });
        this.store.patch(rule.walletId, rule.id, { status: 'needs_attention', lastFailureReason: 'Scheduled occurrence was missed. Manual action is required.' });
        this.emitNotice(rule,'missed','AutoPay missed',`${rule.recipientDisplayName} · scheduled payment was missed. Pay now, skip, or reschedule.`);
        continue;
      }
      await this.executeAndRecord(rule, identity, rule.nextDueAt, { reconcileOnly: false });
    }
    this.onStateChanged(); this.scheduleWake();
  }
  emitNotice(rule, suffix, title, body) {
    const id = `${rule.id}:${rule.nextDueAt || 'none'}:${suffix}`;
    if (this.store.addNotification({ id, walletId: rule.walletId, ruleId: rule.id, type: suffix, title, body })) this.notify({ title, body, ruleId: rule.id });
  }
  async executeAndRecord(rule, identity, scheduledFor, { reconcileOnly }) {
    const settings = this.store.settings();
    const limitApplies = !settings.safetyLimitCurrency || settings.safetyLimitCurrency === rule.currency;
    if (limitApplies && settings.maximumPerAutopayMinor && rule.amountMinor > settings.maximumPerAutopayMinor) {
      this.store.patch(rule.walletId, rule.id, { status: 'needs_attention', lastFailureReason: 'Configured AutoPay maximum amount would be exceeded.' });
      this.emitNotice(rule,'limit','AutoPay needs attention','Configured AutoPay safety limit blocked this occurrence.'); return;
    }
    if (limitApplies && settings.maximumMonthlyAutopayMinor) {
      const dueParts = zonedParts(new Date(scheduledFor), rule.timezone);
      let committed = 0;
      for (const itemRule of this.store.list(rule.walletId)) {
        if (itemRule.currency !== rule.currency) continue;
        for (const occurrence of itemRule.history) {
          if (!['completed','processing'].includes(occurrence.status)) continue;
          const parts = zonedParts(new Date(occurrence.scheduledFor), itemRule.timezone);
          if (parts.year === dueParts.year && parts.month === dueParts.month) committed += itemRule.amountMinor;
        }
      }
      if (committed + rule.amountMinor > settings.maximumMonthlyAutopayMinor) {
        this.store.patch(rule.walletId, rule.id, { status:'needs_attention', lastFailureReason:'Configured monthly AutoPay safety total would be exceeded.' });
        this.emitNotice(rule,'monthly_limit','AutoPay needs attention','Configured monthly AutoPay safety total blocked this occurrence.'); return;
      }
    }
    this.store.recordOccurrence(rule.walletId, rule.id, { ...identity, scheduledFor, status: 'processing', serverStatus: reconcileOnly ? 'reconciling' : 'submitting' });
    try {
      const result = await this.executeOccurrence({ rule, occurrenceId: identity.id, idempotencyKey: identity.idempotencyKey, scheduledFor, reconcileOnly });
      const status = ['completed','failed','processing'].includes(result?.status) ? result.status : 'needs_attention';
      this.store.recordOccurrence(rule.walletId, rule.id, { ...identity, scheduledFor, status, transactionId: result?.transactionId, failureReason: result?.failureReason, serverStatus: result?.serverStatus || result?.status || 'unknown' });
      const next = computeNextDue(rule, new Date(Date.parse(scheduledFor) + 1000));
      const failures = this.store.get(rule.walletId,rule.id)?.failureCount || 0;
      const insufficientBalance = status === 'failed' && /(?:insufficient(?: available)? balance|insufficient[_ -]?funds)/i.test(`${result?.failureReason || ''} ${result?.serverStatus || ''}`);
      const patch = status === 'processing'
        ? { status:'processing', nextDueAt:next, lastFailureReason:undefined }
        : status === 'needs_attention'
          ? { status:'needs_attention', nextDueAt:next, lastFailureReason:result?.failureReason || 'Authoritative AutoPay status requires attention.' }
          : insufficientBalance && settings.pauseOnInsufficientBalance
            ? { status:'needs_attention', nextDueAt:next, lastFailureReason:result?.failureReason || 'Insufficient available balance.' }
            : status === 'failed' && failures >= settings.pauseAfterFailures
              ? { status:'needs_attention', nextDueAt:next, lastFailureReason:result?.failureReason || 'Repeated AutoPay failure.' }
              : { status: next ? 'active' : 'expired', nextDueAt: next, lastFailureReason: status === 'failed' ? result?.failureReason : undefined };
      this.store.patch(rule.walletId, rule.id, patch);
      if (status === 'completed') this.emitNotice({ ...rule, nextDueAt: scheduledFor },'completed','AutoPay completed',`${rule.recipientDisplayName} · ${formatScheduledAmount(rule.amountMinor, rule.currency)} completed according to WALLET.`);
      else if (status === 'failed') this.emitNotice({ ...rule, nextDueAt: scheduledFor },'failed','AutoPay failed',`${rule.recipientDisplayName} · ${result?.failureReason || 'The backend reported failure.'}`);
      else if (status === 'needs_attention') this.emitNotice({ ...rule, nextDueAt: scheduledFor },'uncertain','AutoPay needs attention',`${rule.recipientDisplayName} · payment status could not be confirmed. WALLET will not send it again blindly.`);
    } catch (error) {
      this.store.recordOccurrence(rule.walletId, rule.id, { ...identity, scheduledFor, status:'needs_attention', failureReason:'WALLET could not confirm the authoritative payment result.', serverStatus:'unknown' });
      this.store.patch(rule.walletId, rule.id, { status:'needs_attention', lastFailureReason:'Authoritative AutoPay result is unknown. Manual status check is required.' });
      this.emitNotice({ ...rule, nextDueAt: scheduledFor },'unknown','AutoPay status uncertain','WALLET could not confirm the result and will not retry this occurrence automatically.');
    }
  }
}
