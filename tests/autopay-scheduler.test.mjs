import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AutoPayScheduler, AutoPayStore, computeNextDue, occurrenceIdentity, validateAutopayRule } from '../runtime/autopay-scheduler.mjs';

function rule(overrides={}) {
  return validateAutopayRule({
    id:'rule_1', walletId:'wallet_A', recipientId:'recipient_1', recipientDisplayName:'Alex', amountMinor:1500000, currency:'INR',
    frequency:{kind:'monthly',day:1,missingDayPolicy:'last_day'}, startDate:'2026-08-01', paymentTime:'09:00', timezone:'Asia/Kolkata',
    purpose:'Rent', autopayAuthorizationId:'auth_1234567890123456', status:'active', failureCount:0, history:[], createdAt:'2026-08-01T00:00:00.000Z', updatedAt:'2026-08-01T00:00:00.000Z', ...overrides,
  });
}
function storeWith(ruleInput) { const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wallet-autopay-')); const store=new AutoPayStore(path.join(dir,'autopay.json')); store.upsert(ruleInput); return {store,dir}; }

test('monthly schedule uses explicit timezone and next month correctly', () => {
  const next=computeNextDue(rule(), new Date('2026-08-31T18:00:00.000Z'));
  assert.equal(next,'2026-09-01T03:30:00.000Z');
});

test('weekly schedule calculates requested weekday', () => {
  const next=computeNextDue(rule({frequency:{kind:'weekly',weekday:5},startDate:'2026-08-01'}), new Date('2026-08-29T00:00:00.000Z'));
  assert.equal(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Kolkata',weekday:'long'}).format(new Date(next)),'Friday');
});

test('31st can use last day or skip missing month', () => {
  const last=computeNextDue(rule({frequency:{kind:'monthly',day:31,missingDayPolicy:'last_day'}}), new Date('2026-09-01T00:00:00.000Z'));
  assert.equal(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(last)),'2026-09-30');
  const skipped=computeNextDue(rule({frequency:{kind:'monthly',day:31,missingDayPolicy:'skip'}}), new Date('2026-09-01T00:00:00.000Z'));
  assert.match(skipped,/2026-10-31/);
});

test('occurrence id and idempotency key are stable across restart', () => {
  assert.deepEqual(occurrenceIdentity('rule_1','2026-09-01T03:30:00.000Z'), occurrenceIdentity('rule_1','2026-09-01T03:30:00.000Z'));
});

test('rule validation rejects secret fields and floating minor units', () => {
  assert.throws(()=>validateAutopayRule({...rule(),pin:'123456'}),/cannot contain authentication secrets/i);
  assert.throws(()=>validateAutopayRule({...rule(),amountMinor:12.5}),/integer minor units/i);
});

test('missed occurrence never auto-catches up hours later', async () => {
  const due='2026-09-01T03:30:00.000Z'; const {store,dir}=storeWith(rule({nextDueAt:due})); let executions=0;
  const scheduler=new AutoPayScheduler({store,now:()=>new Date('2026-09-01T09:30:00.000Z'),executeOccurrence:async()=>{executions++;return{status:'completed'};}});
  await scheduler.evaluate('manual');
  const current=store.get('wallet_A','rule_1'); assert.equal(executions,0); assert.equal(current.status,'needs_attention'); assert.equal(current.history.at(-1).status,'missed'); fs.rmSync(dir,{recursive:true,force:true});
});

test('due occurrence executes once and records authoritative completion', async () => {
  const due='2026-09-01T03:30:00.000Z'; const {store,dir}=storeWith(rule({nextDueAt:due})); let executions=0;
  const scheduler=new AutoPayScheduler({store,now:()=>new Date('2026-09-01T03:31:00.000Z'),executeOccurrence:async()=>{executions++;return{status:'completed',transactionId:'tx_1'};}});
  await scheduler.evaluate('manual'); await scheduler.evaluate('manual');
  const current=store.get('wallet_A','rule_1'); assert.equal(executions,1); assert.equal(current.history.filter(x=>x.status==='completed').length,1); assert.equal(current.history.find(x=>x.transactionId==='tx_1').status,'completed'); fs.rmSync(dir,{recursive:true,force:true});
});

test('unknown submission result becomes needs_attention and is never blind-resubmitted', async () => {
  const due='2026-09-01T03:30:00.000Z'; const {store,dir}=storeWith(rule({nextDueAt:due})); let calls=[];
  const scheduler=new AutoPayScheduler({store,now:()=>new Date('2026-09-01T03:31:00.000Z'),executeOccurrence:async({reconcileOnly})=>{calls.push(reconcileOnly); throw new Error('offline');}});
  await scheduler.evaluate('manual'); await scheduler.evaluate('manual');
  assert.deepEqual(calls,[false,true]); const current=store.get('wallet_A','rule_1'); assert.equal(current.status,'needs_attention'); assert.equal(current.history.at(-1).status,'needs_attention'); fs.rmSync(dir,{recursive:true,force:true});
});

test('pause/resume store remains wallet isolated', () => {
  const {store,dir}=storeWith(rule()); store.upsert(rule({id:'rule_B',walletId:'wallet_B',recipientId:'recipient_B'})); store.patch('wallet_A','rule_1',{status:'paused'});
  assert.equal(store.list('wallet_A').length,1); assert.equal(store.list('wallet_B').length,1); assert.equal(store.get('wallet_B','rule_B').status,'active'); fs.rmSync(dir,{recursive:true,force:true});
});

test('processing occurrence is reconciled before any new submission', async () => {
  const due='2026-09-01T03:30:00.000Z'; const {store,dir}=storeWith(rule({nextDueAt:due})); let calls=[];
  const scheduler=new AutoPayScheduler({store,now:()=>new Date('2026-09-01T03:31:00.000Z'),executeOccurrence:async({reconcileOnly})=>{calls.push(reconcileOnly); return reconcileOnly?{status:'completed',transactionId:'tx_done'}:{status:'processing',transactionId:'tx_pending'};}});
  await scheduler.evaluate('manual'); assert.equal(store.get('wallet_A','rule_1').status,'processing');
  await scheduler.evaluate('manual'); assert.deepEqual(calls,[false,true]); assert.equal(store.get('wallet_A','rule_1').status,'active'); assert.equal(store.get('wallet_A','rule_1').history.at(-1).transactionId,'tx_done'); fs.rmSync(dir,{recursive:true,force:true});
});

test('repeated backend failure pauses automatic execution into needs_attention', async () => {
  const due='2026-09-01T03:30:00.000Z'; const {store,dir}=storeWith(rule({nextDueAt:due})); store.updateSettings({pauseAfterFailures:1});
  const scheduler=new AutoPayScheduler({store,now:()=>new Date('2026-09-01T03:31:00.000Z'),executeOccurrence:async()=>({status:'failed',failureReason:'Insufficient available balance'})});
  await scheduler.evaluate('manual'); const current=store.get('wallet_A','rule_1'); assert.equal(current.status,'needs_attention'); assert.match(current.lastFailureReason,/Insufficient/); fs.rmSync(dir,{recursive:true,force:true});
});

test('delete removes only requested wallet rule', () => {
  const {store,dir}=storeWith(rule()); store.upsert(rule({id:'rule_B',walletId:'wallet_B',recipientId:'recipient_B'})); assert.equal(store.remove('wallet_A','rule_1'),true); assert.equal(store.get('wallet_A','rule_1'),null); assert.ok(store.get('wallet_B','rule_B')); fs.rmSync(dir,{recursive:true,force:true});
});

test('insufficient balance can immediately pause the rule without retry hammering', async () => {
  const due='2026-09-01T03:30:00.000Z'; const {store,dir}=storeWith(rule({nextDueAt:due})); store.updateSettings({pauseOnInsufficientBalance:true,pauseAfterFailures:5}); let executions=0;
  const scheduler=new AutoPayScheduler({store,now:()=>new Date('2026-09-01T03:31:00.000Z'),executeOccurrence:async()=>{executions++;return{status:'failed',failureReason:'Insufficient available balance',serverStatus:'INSUFFICIENT_FUNDS'};}});
  await scheduler.evaluate('manual'); await scheduler.evaluate('manual'); const current=store.get('wallet_A','rule_1'); assert.equal(executions,1); assert.equal(current.status,'needs_attention'); assert.match(current.lastFailureReason,/Insufficient/); fs.rmSync(dir,{recursive:true,force:true});
});
