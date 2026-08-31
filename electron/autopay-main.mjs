import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AutoPayScheduler, AutoPayStore, computeNextDue, occurrenceIdentity, validateAutopayRule } from '../runtime/autopay-scheduler.mjs';

function validBackendBaseUrl(raw, packaged) {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    const url = new URL(raw.trim());
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return '';
    if (url.protocol === 'https:') return url.origin;
    if (!packaged && url.protocol === 'http:' && ['127.0.0.1','localhost'].includes(url.hostname)) return url.origin;
  } catch {}
  return '';
}

function publicServerFailure(payload, fallback) {
  const text = typeof payload?.failureReason === 'string' ? payload.failureReason : typeof payload?.message === 'string' ? payload.message : fallback;
  return String(text || fallback).slice(0, 500);
}

export function createAutoPayHost({ app, Notification, powerMonitor, safeStorage, onStateChanged = () => {} }) {
  const store = new AutoPayStore(path.join(app.getPath('userData'), 'data', 'autopay.json'));
  let backendBaseUrl = '';
  let started = false;
  let resumeListener = null;
  const credentialFile = path.join(app.getPath('userData'), 'secure', 'autopay-credentials.json');
  const credentialKey = (walletId, ruleId) => `${walletId}:${ruleId}`;
  function readCredentialMap() { try { const parsed=JSON.parse(fs.readFileSync(credentialFile,'utf8')); return parsed && typeof parsed==='object' && !Array.isArray(parsed) ? parsed : {}; } catch { return {}; } }
  function writeCredentialMap(map) { fs.mkdirSync(path.dirname(credentialFile),{recursive:true,mode:0o700}); const temp=`${credentialFile}.${process.pid}.tmp`; fs.writeFileSync(temp,JSON.stringify(map),{encoding:'utf8',mode:0o600}); fs.renameSync(temp,credentialFile); }
  function setExecutionCredential(walletId, ruleId, credential) { if (typeof credential!=='string'||credential.length<24||credential.length>4096) throw new Error('Backend did not provide a valid scoped AutoPay execution credential.'); if (!safeStorage?.isEncryptionAvailable?.()) throw new Error('Windows secure storage is unavailable; unattended AutoPay cannot be enabled safely.'); const map=readCredentialMap(); map[credentialKey(walletId,ruleId)]=safeStorage.encryptString(credential).toString('base64'); writeCredentialMap(map); }
  function getExecutionCredential(walletId, ruleId) { const value=readCredentialMap()[credentialKey(walletId,ruleId)]; if(typeof value!=='string'||!value) return ''; try { return safeStorage.decryptString(Buffer.from(value,'base64')); } catch { return ''; } }
  function deleteExecutionCredential(walletId, ruleId) { const map=readCredentialMap(); const key=credentialKey(walletId,ruleId); if(!(key in map)) return; delete map[key]; writeCredentialMap(map); }


  async function fetchOccurrenceStatus(rule, occurrenceId) {
    if (!backendBaseUrl) throw new Error('WALLET service unavailable.');
    const executionCredential = getExecutionCredential(rule.walletId, rule.id);
    if (!executionCredential) throw new Error('Scoped AutoPay execution credential is unavailable.');
    const url = `${backendBaseUrl}/v1/autopay/occurrences/${encodeURIComponent(occurrenceId)}?authorizationId=${encodeURIComponent(rule.autopayAuthorizationId)}`;
    const response = await fetch(url, { method:'GET', cache:'no-store', headers:{ Accept:'application/json', 'X-WALLET-AUTOPAY-CREDENTIAL': executionCredential }, signal:AbortSignal.timeout(8000) });
    if (response.status === 404) return null;
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(publicServerFailure(payload, `WALLET status check failed (${response.status}).`));
    return payload;
  }

  async function submitOccurrence({ rule, occurrenceId, idempotencyKey, scheduledFor, reconcileOnly }) {
    const existing = await fetchOccurrenceStatus(rule, occurrenceId).catch((error) => {
      if (reconcileOnly) throw error;
      return null;
    });
    if (existing?.status && existing.status !== 'not_found') {
      return { status: existing.status, transactionId: existing.transactionId, failureReason: existing.failureReason, serverStatus: existing.status };
    }
    if (reconcileOnly) throw new Error('Authoritative occurrence status is unavailable.');
    if (!backendBaseUrl) throw new Error('WALLET service unavailable.');
    const executionCredential = getExecutionCredential(rule.walletId, rule.id);
    if (!executionCredential) throw new Error('Scoped AutoPay execution credential is unavailable.');
    const response = await fetch(`${backendBaseUrl}/v1/autopay/occurrences/execute`, {
      method:'POST', cache:'no-store', signal:AbortSignal.timeout(12000),
      headers:{ 'content-type':'application/json', Accept:'application/json', 'Idempotency-Key':idempotencyKey, 'X-WALLET-AUTOPAY-CREDENTIAL': executionCredential },
      body:JSON.stringify({
        occurrenceId, ruleId:rule.id, walletId:rule.walletId, recipientId:rule.recipientId,
        amountMinor:rule.amountMinor, currency:rule.currency, paymentSourceId:rule.paymentSourceId,
        scheduledFor, autopayAuthorizationId:rule.autopayAuthorizationId,
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { status:'failed', failureReason:publicServerFailure(payload, `WALLET AutoPay request failed (${response.status}).`), serverStatus:String(payload?.status || response.status) };
    }
    return { status:payload?.status, transactionId:payload?.transactionId, failureReason:payload?.failureReason, serverStatus:payload?.status };
  }

  const scheduler = new AutoPayScheduler({
    store,
    executeOccurrence: submitOccurrence,
    notify: ({ title, body }) => { try { if (Notification?.isSupported?.()) new Notification({ title, body }).show(); } catch {} },
    onStateChanged,
  });

  function updateLoginItem(settings = store.settings()) {
    if (process.platform !== 'win32') return;
    app.setLoginItemSettings({ openAtLogin: settings.startWithWindows === true, path: process.execPath, args:['--background'] });
  }

  function hasRunnableRules() { return store.load().rules.some((rule) => rule.status === 'active'); }
  function shouldKeepRunning() { const settings = store.settings(); return settings.backgroundEnabled === true && (settings.autopayEnabled === true || settings.guardianMonitoring === true || settings.backgroundMarketMonitoring === true); }

  function start() {
    if (started) return;
    started = true;
    updateLoginItem();
    scheduler.start();
    resumeListener = () => void scheduler.evaluate('resume');
    powerMonitor?.on?.('resume', resumeListener);
  }
  function configure({ backendUrl }) {
    backendBaseUrl = validBackendBaseUrl(backendUrl, app.isPackaged);
    start();
    return { configured:Boolean(backendBaseUrl) };
  }
  function stop() {
    if (!started) return;
    scheduler.stop();
    if (resumeListener) powerMonitor?.removeListener?.('resume', resumeListener);
    resumeListener = null;
    started = false;
  }

  async function handle(request) {
    const operation = request?.operation;
    if (operation === 'configure') return configure({ backendUrl:request.backendUrl });
    if (operation === 'settings:get') return store.settings();
    if (operation === 'settings:update') {
      const before = store.settings(); const next = store.updateSettings(request.patch || {}); updateLoginItem(next);
      if (before.backgroundEnabled !== next.backgroundEnabled || before.startWithWindows !== next.startWithWindows) onStateChanged();
      void scheduler.evaluate('settings'); return next;
    }
    if (operation === 'list') return store.list(request.walletId);
    if (operation === 'get') return store.get(request.walletId, request.ruleId);
    if (operation === 'notifications') return store.notifications(request.walletId);
    if (operation === 'create') {
      const safe = validateAutopayRule(request.rule);
      const settings = store.settings();
      if (settings.maximumPerAutopayMinor && safe.amountMinor > settings.maximumPerAutopayMinor) throw new Error('AutoPay exceeds the configured per-rule safety limit.');
      setExecutionCredential(safe.walletId, safe.id, request.executionCredential);
      const rule = store.upsert({ ...safe, status:'active', nextDueAt:computeNextDue(safe, new Date(Date.now() - 1000)) }); void scheduler.evaluate('create'); onStateChanged(); return rule;
    }
    if (operation === 'update') {
      const current = store.get(request.walletId, request.ruleId); if (!current) throw new Error('AutoPay rule not found.');
      const safe = validateAutopayRule({ ...current, ...request.patch, id:current.id, walletId:current.walletId, status:'paused' });
      const nextDueAt = computeNextDue({ ...safe, status:'active' }, new Date(Date.now() - 1000));
      if (request.executionCredential) setExecutionCredential(current.walletId, current.id, request.executionCredential);
      const updated = store.upsert({ ...safe, status:request.activate === true ? 'active' : 'paused', nextDueAt }); void scheduler.evaluate('update'); onStateChanged(); return updated;
    }
    if (operation === 'pause') { const updated = store.patch(request.walletId, request.ruleId, { status:'paused' }); store.addNotification({ id:`${updated.id}:${Date.now()}:paused`, walletId:updated.walletId, ruleId:updated.id, type:'paused', title:'AutoPay paused', body:`${updated.recipientDisplayName} · local scheduling is paused.` }); onStateChanged(); return updated; }
    if (operation === 'resume') { const current = store.get(request.walletId, request.ruleId); if (!current) throw new Error('AutoPay rule not found.'); const updated = store.patch(request.walletId, request.ruleId, { status:'active', nextDueAt:computeNextDue({ ...current, status:'active' }, new Date(Date.now() - 1000)), lastFailureReason:undefined }); void scheduler.evaluate('resume-rule'); onStateChanged(); return updated; }
    if (operation === 'delete') { const removed = store.remove(request.walletId, request.ruleId); if(removed) deleteExecutionCredential(request.walletId,request.ruleId); onStateChanged(); return { removed }; }
    if (operation === 'skip-occurrence') {
      const rule = store.get(request.walletId, request.ruleId); if (!rule?.nextDueAt) throw new Error('AutoPay occurrence is unavailable.');
      const identity = occurrenceIdentity(rule.id, rule.nextDueAt);
      store.recordOccurrence(rule.walletId, rule.id, { ...identity, scheduledFor:rule.nextDueAt, status:'skipped' });
      const next = computeNextDue(rule, new Date(Date.parse(rule.nextDueAt)+1000)); const updated = store.patch(rule.walletId, rule.id, { status:next?'active':'expired', nextDueAt:next, lastFailureReason:undefined }); void scheduler.evaluate('skip'); return updated;
    }
    if (operation === 'evaluate') { await scheduler.evaluate('manual'); return { evaluated:true }; }
    if (operation === 'record-manual-result') {
      const rule = store.get(request.walletId, request.ruleId); if (!rule) throw new Error('AutoPay rule not found.');
      const scheduledFor = new Date().toISOString(); const identity = occurrenceIdentity(rule.id, scheduledFor);
      const status = ['completed','failed','processing','needs_attention'].includes(request.result?.status) ? request.result.status : 'needs_attention';
      return store.recordOccurrence(rule.walletId, rule.id, { ...identity, scheduledFor, status, transactionId:request.result?.transactionId, failureReason:request.result?.failureReason, serverStatus:request.result?.status });
    }
    throw new Error('AutoPay operation is not allowed.');
  }

  return { store, scheduler, handle, start, stop, configure, updateLoginItem, hasRunnableRules, shouldKeepRunning, settings:() => store.settings() };
}
