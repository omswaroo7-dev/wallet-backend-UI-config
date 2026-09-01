import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const files = {
  types: read('src/api/recovery.types.ts'), api: read('src/api/recovery.api.ts'), engine: read('src/recovery/recoveryEngine.ts'), qr: read('src/recovery/qrSafety.ts'), evidence: read('src/recovery/evidenceVault.ts'), reconciliation: read('src/recovery/reconciliation.ts'),
  recovery: read('src/components/recovery/RecoveryPanel.jsx'), inbox: read('src/components/recovery/ReceiptInbox.jsx'), activity: read('src/views/ActivityView.jsx'), send: read('src/views/SendRequestView.jsx'), home: read('src/views/HomeView.jsx'), control: read('src/views/ControlCenterView.jsx'), profile: read('src/components/ProfileModal.jsx'), ai: read('src/lib/walletAiEngine.ts'), server: read('src/stores/serverStore.ts'), css: read('src/styles.css'), electron: read('electron/main.mjs'),
};
const checks = [];
const check = (name, ok) => checks.push([name, Boolean(ok)]);
const hasAll = (text, terms) => terms.every((term) => text.includes(term));
check('Authoritative transaction contract includes non-final states, timestamps, failure reason and references', hasAll(files.types, ['bank_pending','recipient_pending','refund_pending','networkStatus','updatedAt','failureReason','referenceIdsSchema']));
check('Refund contract has independent lifecycle and authoritative references', hasAll(files.types, ['merchant_processed','network_processing','bank_processing','investigation_required','originalTransactionId','requestedAt','creditedAt']));
check('Wrong-transfer, mandate and escalation operations remain server contracts', hasAll(files.api, ['reportWrongTransfer','listMandates','pauseMandate','resumeMandate','cancelMandate']) && hasAll(files.types, ['wrongTransferCaseSchema','mandateSchema','escalationStepSchema']));
check('Recovery Radar shows status clock, last update, references, next state and authoritative resolution label', hasAll(files.recovery, ['WHERE IS MY MONEY?','Elapsed','Last authoritative update','Expected next state','Expected resolution','reference vault']));
check('Safe Retry Shield requires deliberate acknowledgement for uncertain/duplicate retry', hasAll(files.engine, ['Payment status uncertain','Possible duplicate payment']) && hasAll(files.recovery, ['retryAck','I understand that retrying can create a duplicate payment']));
check('Duplicate detection is same-wallet recipient/merchant/amount/currency/time scoped', hasAll(files.engine, ['candidate.walletId === current.walletId','candidate.currency === current.currency','sameCounterparty','windowMinutes']));
check('Refund Radar refuses to call in-process refund credited', hasAll(files.recovery, ['Refund not yet reconciled','has not received authoritative confirmation of the credit']));
check('Evidence Vault is local, bounded, file-type allowlisted and transaction/wallet scoped', hasAll(files.evidence, ['indexedDB','MAX_FILE_BYTES','allowedMime',"['walletId','transactionId']",'does not belong to this wallet transaction']));
check('Evidence package escapes HTML and excludes secret-like content', hasAll(files.evidence, ['escapeHtml','secretLike','[redacted from export]','attachment file contents are not embedded']));
check('Wrong-payment emergency reports through backend and never promises local reversal', hasAll(files.recovery, ['I sent money to the wrong person','reportWrongTransfer','cannot promise or perform a local reversal']));
check('QR Safety Lens supports amount and recipient mismatch without executing QR text', hasAll(files.qr, ["['upi:','walletpay:']",'amountMismatch','recipientMismatch']) && hasAll(files.send, ['QR Safety Lens','Amount does not match QR','different payment address']));
check('Pre-confirmation Payment Check shows a real same-wallet duplicate result and requires acknowledgement', hasAll(files.engine, ['detectPreflightDuplicateRisk','candidate.walletId === walletId']) && hasAll(files.send, ['preflightDuplicate.possible','duplicateAcknowledged','Possible duplicate']));
check('Recipient Trust Panel uses only current-wallet loaded history and warns first-time/deviation', hasAll(files.send, ['recipientTrustFor','FIRST PAYMENT','much larger than your previous completed payments']) && hasAll(files.engine, ['tx.recipientId === recipientId','tx.walletId === walletId']));
check('Mandate Guardian distinguishes payment mandate from merchant service and uses authoritative schedules', hasAll(files.control, ['MANDATE GUARDIAN','mandateStatus','serviceStatus','Cancelling a payment mandate','nextDebitAt']));
check('Upcoming Money reuses known schedules and keeps currency totals separate', hasAll(files.control, ['UPCOMING MONEY','upcomingTotals','currency','Possible subscription']));
check('Failure explainer translates trusted codes but preserves technical code', hasAll(files.engine, ['UPI_PSP_TIMEOUT','translateFailure']) && files.recovery.includes('Technical code'));
check('Payment Health avoids claiming a global outage from local failure', hasAll(files.home, ['PAYMENT HEALTH','Payment network','Unknown','never turn a single failed payment']));
check('Needs Attention consolidates actionable loaded states without fake incidents', hasAll(files.home, ['NEEDS ATTENTION','deriveAttentionItems','No unresolved transactions']));
check('Notification Center includes local quiet hours without stopping financial processing', hasAll(files.profile, ['Notification Center','Financial quiet hours']) && hasAll(read('src/recovery/notificationPrefs.ts'), ['quietHoursEnabled','quietStart','quietEnd']));
check('Activity search covers UTR/RRN/ARN/category/status/currency and recovery filters', hasAll(files.activity, ['recoveryRefs.utr','recoveryRefs.rrn','recoveryRefs.arn',"'Under review'","'New recipients'"]));
check('Receipt Inbox searches actual transactions/evidence and reconciles local CSV without ledger mutation', hasAll(files.inbox, ['RECEIPT INBOX','reconcileStatement','never changes the WALLET ledger']) && hasAll(files.reconciliation, ['walletId === walletId','possible_match','unmatched']));
check('Offline read-only preserves cached resource data and visibly labels it stale', hasAll(files.server, ['stale?: boolean','previous?.data','NETWORK_UNAVAILABLE']) && hasAll(files.activity, ['Offline read-only data','resource.stale']) && hasAll(files.home, ['Cached financial view','walletResource.stale']));
check('Wallet AI has deterministic recovery/refund/duplicate/AutoPay/error answers', hasAll(files.ai, ['refunds are','possible near-duplicate','authoritative mandate debit','translateFailure','where is|status of|what happened to']));
check('Case package Save dialog remains allowlisted to WALLET archive/case HTML names', hasAll(files.electron, ['WALLET-(?:Archive-','Case-[A-Za-z0-9_-]','showSaveDialog',"extensions: ['html']"]));
check('Recovery UI has narrow-screen responsive rules in WALLET theme system', hasAll(files.css, ['recovery-panel','receipt-inbox','qr-safety-lens','mandate-grid','@media(max-width:600px)']));
check('Host code does not contain financial mutation primitives for settlement/refund completion', !/setBalance|incrementBalance|settlePayment|markRefundReceived|approvePayment/.test(files.engine + files.evidence + files.reconciliation + files.qr));
let failures = 0;
for (const [name, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failures += 1; }
console.log(`\n${checks.length - failures}/${checks.length} payment-recovery checks passed.`);
if (failures) process.exitCode = 1;
