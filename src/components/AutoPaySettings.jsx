import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, CircleAlert, Pause, Play, Plus, Repeat2, ShieldCheck, Trash2, X } from 'lucide-react';
import { useServerStore } from '@/stores/serverStore';
import { desktopBridge } from '@/platform/desktopBridge';
import { runtimeConfig } from '@/config/runtime';
import { paymentsApi } from '@/api/payments.api';
import { autopayApi } from '@/api/autopay.api';
import { securityApi } from '@/api/security.api';
import { majorToMinor, minorToMajor } from '@/lib/money';
import SecureAuthorizationModal from '@/components/SecureAuthorizationModal.jsx';
import { DURATION_PRESETS, addCalendarDuration, durationLabel, formatFriendlyDate } from '@/autopay/duration.js';

const weekdayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const localDateInput = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0,10); };
const emptyDraft = () => ({ query:'', recipient:null, amount:'', currency:'INR', frequency:'monthly', weekday:new Date().getDay(), monthDay:1, missingDayPolicy:'last_day', startDate:localDateInput(), durationPreset:'1-month', durationValue:1, durationUnit:'months', paymentTime:'09:00', paymentSourceId:'', purpose:'Rent', description:'' });
const formatMoney = (minor, currency) => { try { return new Intl.NumberFormat(undefined,{style:'currency',currency}).format(minorToMajor(minor,currency)); } catch { return `${currency} ${minor}`; } };
const displayStatus = (status) => String(status || 'waiting').replaceAll('_',' ').toUpperCase();
const sameFrequency = (left, right) => left?.kind === right?.kind && (left?.kind === 'weekly' ? left.weekday === right.weekday : left?.day === right?.day && (left?.missingDayPolicy || 'last_day') === (right?.missingDayPolicy || 'last_day'));
const assertAuthorizationMatches = (authorization, request) => {
  if (!authorization || authorization.recipientId !== request.recipientId || authorization.currency !== request.currency || authorization.maximumAmountMinor < request.amountMinor || !sameFrequency(authorization.frequency, request.frequency)) throw new Error('WALLET returned an AutoPay authorization that does not match the reviewed schedule.');
};
const durationFromDraft = (draft) => {
  const preset = draft.durationPreset === 'custom' ? null : DURATION_PRESETS.find((item) => item.id === draft.durationPreset);
  const value = preset ? preset.value : Number(draft.durationValue); const unit = preset ? preset.unit : draft.durationUnit;
  const label = preset?.label || durationLabel(value,unit); const endDate = addCalendarDuration(draft.startDate,value,unit);
  return { value, unit, label, presetId:preset?.id || 'custom', endDate };
};
const inferDurationDraft = (rule) => {
  if (rule?.duration?.value && rule?.duration?.unit) { const preset=DURATION_PRESETS.find((item)=>item.value===rule.duration.value&&item.unit===rule.duration.unit); return {durationPreset:preset?.id||'custom',durationValue:rule.duration.value,durationUnit:rule.duration.unit}; }
  return {durationPreset:'1-month',durationValue:1,durationUnit:'months'};
};
const friendlyDate = (value) => { try { return formatFriendlyDate(value); } catch { return value || '—'; } };


export default function AutoPaySettings() {
  const bridge = desktopBridge();
  const walletId = useServerStore((s) => s.session?.walletId || s.wallet.data?.walletId || '');
  const walletCurrency = useServerStore((s) => s.wallet.data?.currency || 'INR');
  const cards = useServerStore((s) => s.cards.data || []);
  const demoMode = useServerStore((s) => s.demoMode);
  const runtimeMode = useServerStore((s) => s.runtimeMode);
  const previewMode = runtimeMode === 'ui_preview';
  const financialBlocked = demoMode || previewMode;
  const [rules,setRules] = useState([]); const [settings,setSettings] = useState(null); const [draft,setDraft] = useState(() => ({...emptyDraft(),currency:walletCurrency}));
  const [editingId,setEditingId] = useState(''); const [message,setMessage] = useState(''); const [resolving,setResolving] = useState(false); const [pendingAction,setPendingAction] = useState(null); const [disclosure,setDisclosure] = useState(null);
  const timezone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', []);
  const durationPreview = useMemo(() => { try { return {...durationFromDraft(draft),error:''}; } catch(error) { return {endDate:'',error:error instanceof Error?error.message:'Invalid AutoPay duration.'}; } }, [draft.startDate,draft.durationPreset,draft.durationValue,draft.durationUnit]);

  const refresh = async () => {
    if (previewMode || !bridge?.autopay || !walletId) return;
    try { await bridge.autopay.configure(runtimeConfig.apiBaseUrl); const [nextRules,nextSettings] = await Promise.all([bridge.autopay.list(walletId), bridge.autopay.settings()]); setRules(nextRules); setSettings(nextSettings); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'AutoPay background service unavailable.'); }
  };
  useEffect(() => { void refresh(); }, [walletId]);
  useEffect(() => { if (walletCurrency && !editingId) setDraft((d) => ({...d,currency:walletCurrency})); }, [walletCurrency, editingId]);

  const resolveRecipient = async () => {
    if (financialBlocked) { setMessage(previewMode ? "Backend connection required. AutoPay isn't available in UI Preview." : 'AutoPay is disabled in DEMO mode.'); return; }
    if (!draft.query.trim()) return;
    setResolving(true); setMessage('Resolving recipient through WALLET…');
    try { const recipient = await paymentsApi.resolveRecipient(draft.query.trim()); setDraft((d) => ({...d,recipient})); setMessage(`Resolved recipient: ${recipient.displayName}. Confirm carefully before enabling AutoPay.`); }
    catch (error) { setDraft((d) => ({...d,recipient:null})); setMessage(error instanceof Error ? error.message : 'WALLET recipient service unavailable.'); }
    finally { setResolving(false); }
  };

  const buildRequest = () => {
    if (!walletId || !draft.recipient) throw new Error('Resolve and confirm a recipient first.');
    const amountMajor = Number(draft.amount); if (!Number.isFinite(amountMajor) || amountMajor <= 0) throw new Error('Enter a valid amount.');
    const amountMinor = majorToMinor(amountMajor,draft.currency);
    const frequency = draft.frequency === 'weekly' ? {kind:'weekly',weekday:Number(draft.weekday)} : {kind:'monthly',day:Number(draft.monthDay),missingDayPolicy:draft.missingDayPolicy};
    const duration=durationFromDraft(draft);
    return { request:{ walletId, recipientId:draft.recipient.recipientId, amountMinor, currency:draft.currency, frequency, startDate:draft.startDate, endDate:duration.endDate, paymentTime:draft.paymentTime, timezone, paymentSourceId:draft.paymentSourceId || undefined, purpose:draft.purpose || 'Custom' }, duration };
  };

  const openCreate = () => { if (financialBlocked) { setMessage(previewMode ? "Backend connection required. AutoPay changes aren't available in UI Preview." : 'AutoPay changes are disabled in DEMO mode.'); return; } try { const {request,duration}=buildRequest(); setPendingAction({kind:editingId?'update':'create',request,duration,ruleId:editingId}); } catch(error){ setMessage(error instanceof Error?error.message:'Invalid AutoPay rule.'); } };
  const verifyAuthorization = async (secret) => {
    if (financialBlocked) return 'authorization_failed';
    const action = pendingAction; if (!action) return 'authorization_failed';
    const authorization = await securityApi.authorizeHighRiskAction({ actionId:`autopay:${action.ruleId || crypto.randomUUID()}`, purpose:action.kind === 'pay_now' ? 'payment' : 'autopay', secret });
    return authorization.authorized ? 'authorization_success' : 'authorization_failed';
  };
  const finishAuthorized = async () => {
    if (financialBlocked) { setMessage(previewMode ? "Backend connection required. AutoPay changes aren't available in UI Preview." : 'AutoPay changes are disabled in DEMO mode.'); return false; }
    const action=pendingAction; if (!action || !bridge?.autopay) return false;
    try {
      if (action.kind === 'create' || action.kind === 'update') {
        const existingRule = action.kind === 'update' ? rules.find((r)=>r.id===action.ruleId) : null;
        if (action.kind === 'update' && !existingRule?.autopayAuthorizationId) throw new Error('Existing AutoPay authorization is unavailable.');
        const serverAuth = action.kind === 'update'
          ? await autopayApi.updateAuthorization(existingRule.autopayAuthorizationId, action.request)
          : await autopayApi.createAuthorization(action.request);
        if (!['active','pending'].includes(serverAuth.status)) throw new Error(`Backend did not return an active AutoPay authorization (${serverAuth.status}).`);
        assertAuthorizationMatches(serverAuth, action.request);
        const source = cards.find((card)=>card.id===action.request.paymentSourceId);
        if (action.kind === 'create') {
          await bridge.autopay.create({ id:crypto.randomUUID(), ...action.request, duration:action.duration, recipientDisplayName:draft.recipient.displayName, recipientMaskedIdentifier:draft.recipient.maskedIdentifier, paymentSourceLabel:source?.label, description:draft.description || undefined, autopayAuthorizationId:serverAuth.autopayAuthorizationId, authorizationExpiresAt:serverAuth.expiresAt, status:'active', failureCount:0, history:[], createdAt:new Date().toISOString(), updatedAt:new Date().toISOString() }, serverAuth.executionCredential);
          setMessage(settings?.backgroundEnabled ? 'AutoPay enabled with backend-scoped recurring authorization.' : 'AutoPay enabled. Run WALLET in background is off, so local scheduling only works while WALLET remains open.');
        } else {
          await bridge.autopay.update(walletId, action.ruleId, { ...action.request, duration:action.duration, recipientDisplayName:draft.recipient.displayName, recipientMaskedIdentifier:draft.recipient.maskedIdentifier, paymentSourceLabel:source?.label, description:draft.description || undefined, autopayAuthorizationId:serverAuth.autopayAuthorizationId, authorizationExpiresAt:serverAuth.expiresAt }, true, serverAuth.executionCredential);
          setMessage('AutoPay updated and re-authorized.');
        }
        setDraft({...emptyDraft(),currency:walletCurrency}); setEditingId('');
      } else if (action.kind === 'delete') {
        const rule=rules.find((r)=>r.id===action.ruleId); if (!rule) throw new Error('AutoPay rule not found.');
        const revoked=await autopayApi.revokeAuthorization(rule.autopayAuthorizationId); if (!revoked?.revoked) throw new Error('WALLET did not confirm recurring authorization revocation. AutoPay remains listed.');
        await bridge.autopay.remove(walletId,rule.id); setMessage('AutoPay deleted after backend authorization revocation.');
      } else if (action.kind === 'pay_now') {
        const result=await autopayApi.payNow(action.ruleId, `manual_${crypto.randomUUID().replaceAll('-','')}`); await bridge.autopay.recordManualResult(walletId,action.ruleId,result); setMessage(result.status === 'completed' ? 'WALLET reports this payment completed.' : `WALLET reports: ${result.status}.`);
      }
      setPendingAction(null); await refresh(); return true;
    } catch(error) { const fallback=action?.kind==='delete'?'AutoPay cannot be fully cancelled until WALLET reconnects. The local rule remains listed.':'WALLET service unavailable.'; const detail=error instanceof Error?error.message:fallback; setMessage(action?.kind==='delete'&&/unavailable|network|fetch|offline|timed out/i.test(detail)?fallback:detail); setPendingAction(null); return false; }
  };

  const togglePause = async (rule) => {
    if (!bridge?.autopay) return; setMessage('Updating AutoPay through WALLET…');
    try { if (rule.status === 'paused') { await autopayApi.resumeAuthorization(rule.autopayAuthorizationId); await bridge.autopay.resume(walletId,rule.id); } else { await autopayApi.pauseAuthorization(rule.autopayAuthorizationId); await bridge.autopay.pause(walletId,rule.id); } await refresh(); setMessage(rule.status === 'paused'?'AutoPay resumed.':'AutoPay paused.'); }
    catch(error){ setMessage(error instanceof Error?error.message:'WALLET service unavailable. Local state was not falsely changed.'); }
  };
  const editRule = (rule) => { const duration=inferDurationDraft(rule); setEditingId(rule.id); setDraft({ query:rule.recipientMaskedIdentifier || rule.recipientDisplayName, recipient:{recipientId:rule.recipientId,displayName:rule.recipientDisplayName,maskedIdentifier:rule.recipientMaskedIdentifier}, amount:String(minorToMajor(rule.amountMinor,rule.currency)), currency:rule.currency, frequency:rule.frequency.kind, weekday:rule.frequency.kind==='weekly'?rule.frequency.weekday:new Date().getDay(), monthDay:rule.frequency.kind==='monthly'?rule.frequency.day:1, missingDayPolicy:rule.frequency.kind==='monthly'?rule.frequency.missingDayPolicy:'last_day', startDate:rule.startDate, ...duration, paymentTime:rule.paymentTime || '09:00', paymentSourceId:rule.paymentSourceId || '', purpose:rule.purpose || 'Custom', description:rule.description || '' }); };
  const applySettings = async (patch) => { if (!bridge?.autopay) return; try { const next=await bridge.autopay.updateSettings(patch); setSettings(next); } catch(error){ setMessage(error instanceof Error?error.message:'Background settings unavailable.'); } };
  const requestBackgroundSetting = (patch,title,body) => setDisclosure({patch,title,body});

  if (!bridge?.autopay) return <div className="autopay-unavailable"><CircleAlert size={18}/><span><strong>AutoPay requires the WALLET desktop application.</strong><small>The browser UI cannot create a Windows background scheduler.</small></span></div>;

  return <div className="autopay-settings">
    {previewMode && <div className="autopay-preview-note" role="status"><CircleAlert size={15}/><span><strong>UI Preview</strong><small>Inspect AutoPay safely. Recipient resolution, authorization, rule changes, and payment execution are unavailable until WALLET servers reconnect.</small></span></div>}
    <section className="settings-money-card autopay-background-card"><div className="settings-card-heading"><strong>Background & AutoPay</strong><Repeat2 size={20}/></div><p>Local scheduling is lightweight. The scheduler decides when a rule is due; only the authoritative WALLET service can settle money.</p>{settings && <div className="autopay-toggle-grid">
      <label><span><strong>Run WALLET in background</strong><small>Required for local AutoPay while the main window is closed.</small></span><input type="checkbox" checked={settings.backgroundEnabled} onChange={(e)=>requestBackgroundSetting({backgroundEnabled:e.target.checked},'Background operation',e.target.checked?'WALLET will remain in the Windows tray so AutoPay and enabled monitoring can continue.':'If WALLET fully closes, local AutoPay cannot run until you open WALLET again.')} /></label>
      <label><span><strong>Start WALLET with Windows</strong><small>Helps local AutoPay resume after a PC restart. User-controlled and per-user.</small></span><input type="checkbox" checked={settings.startWithWindows} onChange={(e)=>requestBackgroundSetting(e.target.checked?{startWithWindows:true,backgroundEnabled:true}:{startWithWindows:false},'Windows startup',e.target.checked?'WALLET will start in background mode when you sign in to Windows. This also enables Run WALLET in background.':'WALLET will no longer start automatically with Windows.')} /></label>
      <label><span><strong>AutoPay enabled</strong><small>Master switch for local due-time scheduling. It does not revoke backend authorizations.</small></span><input type="checkbox" checked={settings.autopayEnabled} onChange={(e)=>applySettings({autopayEnabled:e.target.checked})}/></label>
      <label><span><strong>Pre-debit notifications</strong><small>Local reminders before known scheduled occurrences.</small></span><input type="checkbox" checked={settings.preDebitNotifications} onChange={(e)=>applySettings({preDebitNotifications:e.target.checked})}/></label>{settings.preDebitNotifications&&<><label><span><strong>24 hours before</strong><small>Notify approximately one day before the scheduled debit.</small></span><input type="checkbox" checked={settings.preDebit24h} onChange={(e)=>applySettings({preDebit24h:e.target.checked})}/></label><label><span><strong>1 hour before</strong><small>Notify approximately one hour before the scheduled debit.</small></span><input type="checkbox" checked={settings.preDebit1h} onChange={(e)=>applySettings({preDebit1h:e.target.checked})}/></label></>}
      <label><span><strong>Guardian monitoring</strong><small>Keep existing local monitoring available in background.</small></span><input type="checkbox" checked={settings.guardianMonitoring} onChange={(e)=>applySettings({guardianMonitoring:e.target.checked})}/></label>
      <label><span><strong>Background market monitoring</strong><small>Not connected in this build. Market data remains on-demand.</small></span><input type="checkbox" checked={false} disabled aria-disabled="true" /></label>
    </div>}
    {settings && <div className="autopay-safety-grid"><label><span>Maximum amount per AutoPay · {walletCurrency}</span><input inputMode="decimal" defaultValue={settings.maximumPerAutopayMinor ? String(minorToMajor(settings.maximumPerAutopayMinor,settings.safetyLimitCurrency||walletCurrency)) : ''} placeholder="No local limit" onBlur={(e)=>{const value=Number(e.target.value);void applySettings({maximumPerAutopayMinor:Number.isFinite(value)&&value>0?majorToMinor(value,walletCurrency):null,safetyLimitCurrency:walletCurrency});}} /></label><label><span>Maximum monthly AutoPay total · {walletCurrency}</span><input inputMode="decimal" defaultValue={settings.maximumMonthlyAutopayMinor ? String(minorToMajor(settings.maximumMonthlyAutopayMinor,settings.safetyLimitCurrency||walletCurrency)) : ''} placeholder="No local limit" onBlur={(e)=>{const value=Number(e.target.value);void applySettings({maximumMonthlyAutopayMinor:Number.isFinite(value)&&value>0?majorToMinor(value,walletCurrency):null,safetyLimitCurrency:walletCurrency});}} /></label><label><span>Pause on insufficient balance</span><input type="checkbox" checked={settings.pauseOnInsufficientBalance} onChange={(e)=>applySettings({pauseOnInsufficientBalance:e.target.checked})}/></label><label><span>Pause after repeated failures</span><select value={settings.pauseAfterFailures} onChange={(e)=>applySettings({pauseAfterFailures:Number(e.target.value)})}>{[1,2,3,4,5].map((n)=><option key={n} value={n}>{n} failure{n===1?'':'s'}</option>)}</select></label></div>}
    <small className="autopay-limit-note">Local safety limits are an additional host-side brake. The backend may enforce stricter limits and remains authoritative.</small></section>

    {disclosure && <section className="autopay-disclosure"><ShieldCheck size={19}/><div><strong>{disclosure.title}</strong><p>{disclosure.body}</p><small>You can change this later in Settings → Background & AutoPay.</small></div><div><button onClick={()=>setDisclosure(null)}>Cancel</button><button className="settings-primary" onClick={async()=>{await applySettings(disclosure.patch);setDisclosure(null);}}>Confirm</button></div></section>}

    <section className="settings-money-card autopay-create-card"><div className="settings-card-heading"><strong>{editingId?'Edit AutoPay':'Add AutoPay'}</strong><Plus size={20}/></div>
      <div className="autopay-form-grid"><label className="wide"><span>Saved contact / phone number</span><div className="autopay-resolve-row"><input value={draft.query} onChange={(e)=>setDraft({...draft,query:e.target.value,recipient:null})} placeholder="Phone number or saved contact"/><button type="button" disabled={resolving||!draft.query.trim()||financialBlocked} onClick={()=>void resolveRecipient()}>{resolving?'Resolving…':'Resolve'}</button></div>{draft.recipient && <small className="autopay-resolved"><CheckCircle2 size={13}/>Resolved recipient: <strong>{draft.recipient.displayName}</strong>{draft.recipient.maskedIdentifier?` · ${draft.recipient.maskedIdentifier}`:''}</small>}</label>
      <label><span>Amount</span><input inputMode="decimal" value={draft.amount} onChange={(e)=>setDraft({...draft,amount:e.target.value})} placeholder="15000.00"/></label><label><span>Currency</span><input value={draft.currency} maxLength={3} onChange={(e)=>setDraft({...draft,currency:e.target.value.toUpperCase().replace(/[^A-Z]/g,'').slice(0,3)})}/></label>
      <label><span>Frequency</span><select value={draft.frequency} onChange={(e)=>setDraft({...draft,frequency:e.target.value})}><option value="monthly">Monthly</option><option value="weekly">Weekly</option></select></label>
      {draft.frequency==='weekly'?<label><span>Payment day</span><select value={draft.weekday} onChange={(e)=>setDraft({...draft,weekday:Number(e.target.value)})}>{weekdayNames.map((name,index)=><option key={name} value={index}>{name}</option>)}</select></label>:<><label><span>Pay on day</span><input type="number" min="1" max="31" value={draft.monthDay} onChange={(e)=>setDraft({...draft,monthDay:Number(e.target.value)})}/></label>{Number(draft.monthDay)===31&&<label><span>Months without 31st</span><select value={draft.missingDayPolicy} onChange={(e)=>setDraft({...draft,missingDayPolicy:e.target.value})}><option value="last_day">Use last day of month</option><option value="skip">Skip that month</option></select></label>}</>}
      <label><span>Start date</span><input type="date" value={draft.startDate} onChange={(e)=>setDraft({...draft,startDate:e.target.value})}/></label><label><span>Local payment time</span><input type="time" value={draft.paymentTime} onChange={(e)=>setDraft({...draft,paymentTime:e.target.value})}/></label><label><span>AutoPay Duration</span><select value={draft.durationPreset} onChange={(e)=>setDraft({...draft,durationPreset:e.target.value})}>{DURATION_PRESETS.map((item)=><option key={item.id} value={item.id}>{item.label}</option>)}<option value="custom">Custom</option></select></label>{draft.durationPreset==='custom'&&<div className="autopay-duration-custom"><label><span>Custom value</span><input type="number" min="1" step="1" value={draft.durationValue} onChange={(e)=>setDraft({...draft,durationValue:e.target.value})}/></label><label><span>Unit</span><select value={draft.durationUnit} onChange={(e)=>setDraft({...draft,durationUnit:e.target.value})}><option value="days">Days</option><option value="weeks">Weeks</option><option value="months">Months</option><option value="years">Years</option></select></label></div>}<div className={`autopay-duration-summary wide ${durationPreview.error?'error':''}`}><span><small>Starts</small><strong>{friendlyDate(draft.startDate)}</strong></span><span><small>Duration</small><strong>{durationPreview.error?'Invalid':durationPreview.label}</strong></span><span><small>Ends</small><strong>{durationPreview.error?'—':friendlyDate(durationPreview.endDate)}</strong></span>{durationPreview.error&&<p><CircleAlert size={14}/>{durationPreview.error}</p>}</div>
      <label><span>Payment source</span><select value={draft.paymentSourceId} onChange={(e)=>setDraft({...draft,paymentSourceId:e.target.value})}><option value="">Backend default / ask policy</option>{cards.map((card)=><option key={card.id} value={card.id}>{card.label} •••• {card.last4}</option>)}</select></label><label><span>Purpose</span><select value={draft.purpose} onChange={(e)=>setDraft({...draft,purpose:e.target.value})}><option>Rent</option><option>Subscription</option><option>Insurance</option><option>Custom</option></select></label><label className="wide"><span>Description</span><input maxLength={500} value={draft.description} onChange={(e)=>setDraft({...draft,description:e.target.value})} placeholder="Optional local label"/></label></div>
      <div className="autopay-form-footer"><span><CalendarClock size={15}/>{timezone} · integer minor units are used internally.</span><div>{editingId&&<button type="button" onClick={()=>{setEditingId('');setDraft({...emptyDraft(),currency:walletCurrency});}}>Cancel edit</button>}<button type="button" className="settings-primary" disabled={!draft.recipient||!draft.amount||financialBlocked||Boolean(durationPreview.error)} onClick={openCreate}>{editingId?'Review & re-authorize':'Review & authorize'}</button></div></div>
    </section>

    <section className="settings-money-card autopay-list-card"><div className="settings-card-heading"><strong>AutoPay</strong><Repeat2 size={20}/></div><div className="autopay-rule-list">{rules.map((rule)=><article key={rule.id} className={`autopay-rule ${rule.status}`}><header><div><strong>{rule.recipientDisplayName}</strong><small>{formatMoney(rule.amountMinor,rule.currency)} · {rule.frequency.kind==='weekly'?`Weekly · ${weekdayNames[rule.frequency.weekday]}`:`Monthly · day ${rule.frequency.day}`} · {rule.purpose}</small></div><span>{displayStatus(rule.status)}</span></header><div className="autopay-facts"><span><small>Next payment</small><strong>{rule.nextDueAt?new Date(rule.nextDueAt).toLocaleString():'Not scheduled'}</strong></span><span><small>Last payment</small><strong>{rule.history.length?`${new Date(rule.history.at(-1).scheduledFor).toLocaleDateString()} · ${displayStatus(rule.history.at(-1).status)}`:'No occurrence yet'}</strong></span><span><small>Payment source</small><strong>{rule.paymentSourceLabel||'Backend default / policy'}</strong></span><span><small>Rule ends</small><strong>{friendlyDate(rule.endDate)}</strong></span><span><small>Timezone</small><strong>{rule.timezone}</strong></span></div>{rule.lastFailureReason&&<p className="autopay-attention"><CircleAlert size={14}/>{rule.lastFailureReason}</p>}<div className="autopay-actions"><button onClick={()=>void togglePause(rule)}>{rule.status==='paused'?<Play size={14}/>:<Pause size={14}/>} {rule.status==='paused'?'Resume':'Pause'}</button><button onClick={()=>editRule(rule)}>{rule.status==='needs_attention'?'Reschedule / edit':'Edit'}</button><button onClick={()=>setPendingAction({kind:'pay_now',ruleId:rule.id})}>Pay now</button>{rule.status==='needs_attention'&&<button onClick={()=>void bridge.autopay.skipOccurrence(walletId,rule.id).then(refresh)}>Skip occurrence</button>}<button className="danger-outline" onClick={()=>setPendingAction({kind:'delete',ruleId:rule.id})}><Trash2 size={14}/>Delete</button></div><details><summary>Occurrence history</summary><div className="autopay-history">{[...rule.history].reverse().map((item)=><span key={item.id}><time>{new Date(item.scheduledFor).toLocaleString()}</time><strong>{displayStatus(item.status)}</strong><small>{item.transactionId||item.failureReason||item.serverStatus||'No server reference supplied'}</small></span>)}{!rule.history.length&&<p>No AutoPay occurrences have been recorded.</p>}</div></details></article>)}{!rules.length&&<div className="control-empty">No local AutoPay rules. WALLET will not invent schedules from inferred subscriptions.</div>}</div></section>
    <p className="autopay-service-note"><ShieldCheck size={14}/>AutoPay schedules live locally, but every actual payment remains server-authoritative. If this Windows device is off or WALLET background service is not running at due time, WALLET marks the occurrence missed and does not silently catch up.</p>
    {message&&<p className="settings-privacy-note">{message}</p>}
    <SecureAuthorizationModal open={Boolean(pendingAction)} title={pendingAction?.kind==='delete'?'AUTHORIZE AUTOPAY DELETION':pendingAction?.kind==='pay_now'?'AUTHORIZE PAYMENT':editingId?'AUTHORIZE AUTOPAY CHANGE':'AUTHORIZE AUTOPAY'} recipient={pendingAction?.kind==='delete'||pendingAction?.kind==='pay_now'?rules.find((r)=>r.id===pendingAction.ruleId)?.recipientDisplayName:draft.recipient?.displayName} amount={pendingAction?.kind==='delete'?undefined:pendingAction?.kind==='pay_now'?(()=>{const r=rules.find((x)=>x.id===pendingAction.ruleId);return r?formatMoney(r.amountMinor,r.currency):undefined;})():draft.amount?`${draft.currency} ${draft.amount}`:undefined} details={pendingAction?.kind==='create'||pendingAction?.kind==='update'?[{label:'Frequency',value:draft.frequency==='weekly'?`Weekly · ${weekdayNames[draft.weekday]}`:`Monthly · day ${draft.monthDay}`},{label:'Starts',value:friendlyDate(draft.startDate)},{label:'Duration',value:durationPreview.error?'Invalid':durationPreview.label},{label:'Ends',value:durationPreview.endDate?friendlyDate(durationPreview.endDate):'—'},{label:'Time zone',value:timezone},{label:'Payment source',value:cards.find((c)=>c.id===draft.paymentSourceId)?.label||'Backend policy'}]:[]} onCancel={()=>setPendingAction(null)} onAuthorize={verifyAuthorization} onAuthorized={finishAuthorized}/>
  </div>;
}
