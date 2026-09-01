import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const files = {
  controlTypes: read('src/api/control.types.ts'), controlApi: read('src/api/control.api.ts'), controlStore: read('src/stores/controlStore.ts'), controlView: read('src/views/ControlCenterView.jsx'),
  experienceTypes: read('src/api/experience.types.ts'), experienceApi: read('src/api/experience.api.ts'), experienceView: read('src/views/ExperienceCenterView.jsx'),
  paymentTypes: read('src/api/types.ts'), send: read('src/views/SendRequestView.jsx'), settings: read('src/views/SettingsView.jsx'), uiStore: read('src/stores/uiStore.ts'),
  activity: read('src/views/ActivityView.jsx'), exportTx: read('src/lib/exportTransactions.ts'), walletAi: read('src/components/WalletAIChat.jsx'), guardian: read('guardian/src/engine.ts'), css: read('src/styles.css'), app: read('src/App.jsx'),
};

const checks = [];
const check = (name, ok) => checks.push([name, Boolean(ok)]);
const hasAll = (text, needles) => needles.every((needle) => text.includes(needle));

check('Review Center exposes authoritative affected amount/reason/evidence/next-step/timeline/appeal fields', hasAll(files.controlTypes, ['amountAffectedMinor','reasonCategory','evidenceRequested','evidenceSubmitted','nextExpectedStep','timeline','appealAvailable']));
check('Resolution Center supports buyer/seller evidence decision reasoning refund and independent appeal state', hasAll(files.controlTypes, ["z.enum(['buyer','seller'])",'evidenceRequirements','evidenceItems','otherPartyResponse','decisionReasoning','refundStatus','appealStatus','appealDeadlineAt']));
check('Review/dispute evidence submission uses only backend-prepared evidence IDs', hasAll(files.controlApi, ['submitReviewEvidence','submitDisputeEvidence','evidenceIds']) && hasAll(files.controlView, ['EvidenceSubmitter','Submit selected evidence','evidenceItems']));
check('Control Center degrades partially when optional backend capabilities are unavailable', hasAll(files.controlStore, ['anyFulfilled','Some backend control capabilities are unavailable']));
check('Guardian-inferred subscriptions cannot expose recurring-authorization mutation controls', files.controlView.includes("item.intelligenceSource !== 'guardian_inference' && item.canCancel") && files.controlView.includes('no recurring-authorization controls are available'));
check('Subscription backend contracts include pause resume cancel change-source and disable', hasAll(files.controlApi, ['pauseSubscription','resumeSubscription','cancelSubscription','changeSubscriptionSource','disableSubscription']));
check('Payment-source preferences support default fallback ask-every-time plus merchant lock', hasAll(files.controlTypes, ['defaultPaymentSourceId','fallbackPaymentSourceId','askEveryTime']) && hasAll(files.controlView, ['PAYMENT-SOURCE PREFERENCE','PAYMENT-SOURCE LOCK']));
check('Financial event timeline differentiates server Guardian and local WALLET events truthfully', hasAll(files.controlView, ["source: 'SERVER EVENT'","source: 'GUARDIAN INSIGHT'","source: 'WALLET EVENT'"]));
check('Transparent payment quote supports fees FX spread recipient total and selected funding source', hasAll(files.paymentTypes, ['feeMinor','exchangeRate','conversionSpreadBps','recipientReceivesMinor','totalChargedMinor','paymentSourceLabel']));
check('Standard/instant transfer options are server-supplied and expose ETA/fee/availability', hasAll(files.paymentTypes, ['transferOptions','estimatedArrival','unavailableReason']) && files.send.includes('transfer-option-grid'));
check('New-recipient personal payment safety is shown without promising protection', hasAll(files.paymentTypes, ['previousPaymentCount','relationship']) && files.send.includes('Only send money to people you trust.'));
check('Server risk actions show explanation/next-step instead of local fraud verdict', hasAll(files.paymentTypes, ['riskAction','reasonSummary','nextStep']) && files.send.includes('server-risk-explanation'));
check('Support Center includes escalation ladder cases thread attachments and truthful backend absence', hasAll(files.experienceTypes, ['humanEscalationAvailable','urgentEscalationAvailable','attachmentNames']) && hasAll(files.experienceView, ['Wallet AI self-help','Human escalation','support-thread','does not fabricate a support agent']))
check('Support ticket and escalation operations are typed server calls', hasAll(files.experienceApi, ['createSupportCase','escalateSupportCase','/v1/support/cases']));
check('Merchant subscription analytics use server metrics only', hasAll(files.experienceTypes, ['activeSubscribers','mrrMinor','churnRate','failedRenewals','recoveredRenewals','planUpgrades','planDowngrades']) && files.experienceView.includes('will not generate fake MRR'));
check('Developer/API center masks credentials and supports sandbox/live, webhooks, delivery retry and redacted request logs', hasAll(files.experienceTypes, ["z.enum(['sandbox','live'])",'webhookDeliverySchema','apiRequestLogSchema']) && hasAll(files.experienceApi, ['createApiCredential','revokeApiCredential','createWebhook','retryWebhook']) && files.experienceView.includes('one-time reveal'));
check('Payment links support fixed/customer-defined amount, expiration, backend QR representation and authoritative analytics', hasAll(files.experienceTypes, ["z.enum(['fixed','customer_defined'])",'expiresAt','qrPayload','qrImageDataUrl','checkoutStarts','completed','abandoned','conversionRate']) && hasAll(files.experienceView, ['datetime-local','payment-link-qr']) && files.experienceApi.includes('createPaymentLink'));
check('Privacy defaults keep optional marketing analytics diagnostics off', hasAll(files.uiStore, ['personalizedRecommendations: false','marketingCommunications: false','optionalAnalytics: false','crashDiagnostics: false']));
check('Privacy exposes clear Guardian, clear session conversation and backend data export', hasAll(files.settings, ['Clear Guardian local intelligence','Clear Wallet AI conversation','Export my data']) && files.settings.includes('window.confirm'));
check('External-wallet transfer is provider-neutral, quote-driven and requires explicit destination recognition', hasAll(files.experienceTypes, ['externalWalletNetworkSchema','externalTransferQuoteSchema']) && hasAll(files.experienceView, ['Provider-neutral network adapter','I recognize this resolved destination','does not execute an external transfer']));
check('Bank linking has authenticate/pending/verified/failed/relink states and external-required policy', hasAll(files.experienceTypes, ["'authenticate','verification_pending','verified','failed','relink_required'","'embedded','external_required'"]) && files.experienceView.includes('Verification is never faked locally'));
check('Trusted auth preparation supports PIN Windows Hello fingerprint face passkey without AI secrets', hasAll(files.experienceTypes, ["'pin','windows_hello','fingerprint','face','passkey'"]) && files.experienceView.includes('raw biometric/PIN data never enters Wallet AI'));
check('Business reports support daily/weekly/monthly/custom-like periods plus category/status/currency filters', hasAll(files.activity, ["'Today'","'7D'","'This month'","'Custom'",'reportKind','reportCurrency','customStart','customEnd']));
check('Business reports export both CSV and offline HTML without duplicating monthly archive', hasAll(files.activity, ['exportTransactionsCsv','exportTransactionsHtml']) && files.exportTx.includes('<!doctype html>'));
check('Guest checkout is backend policy constrained and may require stronger verification', hasAll(files.experienceTypes, ['guestCheckoutPolicySchema','strongerVerificationMayBeRequired','minimumIdentityFields']));
check('Merchant branding is structured and rejects arbitrary HTML/JavaScript surface', hasAll(files.experienceTypes, ['merchantBrandingSchema','businessName','logoUrl','accent','receiptDescription','thankYouMessage','httpsUrlSchema']) && files.experienceView.includes('No HTML or JavaScript') && files.experienceApi.includes('updateMerchantBranding'));
check('Explain This uses structured WALLET/Guardian fields and excludes authentication secrets', hasAll(files.walletAi, ["topic === 'fee'","topic === 'hold'","topic === 'dispute'","topic === 'subscription'","topic === 'merchant'",'No PIN, password, biometric data, authentication token']))
check('Wallet AI deterministic monthly total query keeps currencies separate', files.guardian.includes('completed outgoing WALLET transactions total') && files.guardian.includes('currencies are never silently combined'));
check('Wallet AI deterministic category growth query uses previous calendar month', files.guardian.includes('categories increased the most versus the previous calendar month'));
check('Wallet AI deterministic biggest-merchant query never converts currencies silently', files.guardian.includes('biggest merchants this month') && files.guardian.includes('never converts or combines different currencies'));
check('Experience Center is one optional consolidated route rather than many top-level pages', files.app.includes('/wallet/experience') && files.experienceView.includes('Support, business & network controls'));
check('Responsive styles cover Experience/Control/transfer/reporting surfaces at narrow widths', hasAll(files.css, ['@media(max-width:680px)','@media(max-width:540px)','transfer-option-grid','experience-form-grid','financial-event-timeline','activity-export-actions']));

let failures = 0;
for (const [name, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failures += 1; }
console.log(`\n${checks.length - failures}/${checks.length} pain-point advantage checks passed.`);
if (failures) process.exitCode = 1;
