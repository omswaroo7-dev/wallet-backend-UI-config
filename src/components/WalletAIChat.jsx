import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bot, ChevronDown, Mic, MicOff, Send, Settings2, ShieldCheck, Trash2, Volume2 } from 'lucide-react';
import { useUiStore } from '@/stores/uiStore';
import { useServerStore } from '@/stores/serverStore';
import { useGuardianStore } from '@/stores/guardianStore';
import { useControlStore } from '@/stores/controlStore';
import { generateWalletAiResponse } from '@/lib/walletAiEngine';
import { dismissTransientUi, useAnimatedPresence, useTransientDismiss } from '@/hooks/useAutoDismiss.js';
import DemoBadge from '@/components/states/DemoBadge';
import { casualLocalReply, parseLocalUiIntent } from '@/ai/walletUiController';
import { assertWalletUiAction, walletUiRoutes } from '@/ai/uiActions';
import { CURRENCY_CODES } from '@/lib/currencyEngine.js';
import { formatMinorForDisplay, minorToMajor } from '@/lib/money';
import { WalletModelStatus } from '@/components/WalletModelSettings.jsx';
import { desktopBridge } from '@/platform/desktopBridge';
import { MarketMessageCards } from '@/components/ai/MarketCards.jsx';
import { BUILTIN_FONTS } from '@/lib/typographyEngine.js';

const QUICK_PROMPTS = ['Where is my pending payment?', 'Which refunds are still pending?', 'AI & Cloud spend this month', 'When is my next AutoPay?'];
const GUARDIAN_QUERY = /\b(spend|spent|subscription|recurring|unusual|duplicate|merchant|company|first time|cloud|ai|categor|price change|payment purpose)\b/i;
const PUBLIC_QUERY = /\b(stock|market|ticker|quote|worth|bitcoin|btc|ethereum|ether|eth|apple|aapl|microsoft|msft|nvidia|nvda|tesla|tsla|gold|silver|oil|nasdaq|dow|s&p|convert|exchange|fx|currency|inflation|cpi)\b/i;
const formatNativeMinor = (amountMinor, currency) => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(minorToMajor(amountMinor, currency)); } catch { return `${currency} ${minorToMajor(amountMinor, currency).toFixed(2)}`; } };
const ACTIVITY_LABELS = { idle: 'Ready', thinking_local: 'Thinking locally', checking_wallet: 'Checking WALLET', checking_guardian: 'Checking Guardian', researching_company: 'Researching company', checking_market: 'Checking live market data', awaiting_confirmation: 'Awaiting confirmation', completed: 'Completed', unable: 'Unable to complete' };

function Sparkline({ values = [] }) {
  const points = useMemo(() => {
    const clean = values.map(Number).filter(Number.isFinite);
    if (clean.length < 2) return '';
    const min = Math.min(...clean); const max = Math.max(...clean); const span = max - min || 1;
    return clean.map((value, index) => `${((index / (clean.length - 1)) * 100).toFixed(2)},${(28 - ((value - min) / span) * 24).toFixed(2)}`).join(' ');
  }, [values]);
  return points ? <svg className="ai-mini-sparkline" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polyline points={points} /></svg> : null;
}

function MessageCard({ message, user, liveData }) {
  const isUser = message.role === 'user';
  const name = user?.name || (isUser ? 'You' : 'Wallet AI');
  const initials = name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
  return <article className={`ai-message ${isUser ? 'user' : 'assistant'} ${message.kind || ''}`}>
    <div className={`ai-message-avatar ${isUser ? 'user' : 'guardian'}`}>{isUser ? (user?.avatarUrl ? <img src={user.avatarUrl} alt="" /> : <span>{initials || 'U'}</span>) : <Bot size={18} />}</div>
    <div className="ai-message-body"><header><strong>{isUser ? name : 'Wallet AI'}</strong><time>{new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></header><p>{message.content}</p>
      <MarketMessageCards market={message.market} liveData={liveData} />
      {!!message.cards?.length && !message.market && <div className="ai-answer-cards">{message.cards.map((card, index) => <div className={`ai-answer-card ${card.tone || ''}`} key={`${card.label}-${index}`}><span>{card.label}</span><strong>{card.value}</strong><Sparkline values={card.sparkline} /></div>)}</div>}
      {!!message.sources?.length && <div className="ai-source-row">{message.sources.map((source, index) => <span key={`${source.label}-${index}`}><ShieldCheck size={12} /><strong>{source.label}</strong>{source.detail ? ` · ${source.detail}` : ''}</span>)}</div>}
      {message.disclaimer && <small className="ai-disclaimer">{message.disclaimer}</small>}
    </div>
  </article>;
}

function PolicyPanel({ compact = false }) {
  const policy = useUiStore((state) => state.aiChat.policy);
  const open = useUiStore((state) => state.aiChat.policyOpen);
  const setOpen = useUiStore((state) => state.setAiPolicyOpen);
  const update = useUiStore((state) => state.updateAiPolicy);
  const panelRef = useRef(null);
  const close = useCallback(() => setOpen(false), [setOpen]);
  const presence = useAnimatedPresence(open, 240);
  useTransientDismiss({ open, onDismiss: close, containerRef: panelRef, closeOnOutside: true, closeOnEscape: true, closeOnWindowBlur: false });
  if (!presence.present) return null;
  return <section ref={panelRef} className={`ai-policy-panel transient-inline-panel ${compact ? 'compact' : ''}`} data-state={presence.phase}>
    <header><div><ShieldCheck size={17} /><span><strong>Guardian Policy</strong><small>Read-only frontend policy controls.</small></span></div><button onClick={close}><ChevronDown size={18} /></button></header>
    <div className="ai-policy-grid">
      <label><span><strong>Public market & FX data</strong><small>Allow external read-only reference checks.</small></span><input type="checkbox" checked={policy.liveData} onChange={(event) => update({ liveData: event.target.checked })} /></label>
      <label><span><strong>Wallet analysis</strong><small>Analyze only validated authoritative server data.</small></span><input type="checkbox" checked={policy.walletAnalysis} onChange={(event) => update({ walletAnalysis: event.target.checked })} /></label>
      <label><span><strong>Autonomous execution</strong><small>Unavailable. The frontend has no financial authority.</small></span><input type="checkbox" checked={false} disabled /></label>
      <label className="ai-policy-limit"><span><strong>Autonomous spend ceiling</strong><small>Not applicable until a real backend policy contract exists.</small></span><input value="Backend required" disabled /></label>
    </div>
  </section>;
}

export default function WalletAIChat({ compact = false, title = 'Wallet AI', subtitle = 'Guardian System · financial intelligence' }) {
  const navigate = useNavigate(); const [searchParams] = useSearchParams();
  const user = useServerStore((state) => state.user.data);
  const wallet = useServerStore((state) => state.wallet);
  const transactions = useServerStore((state) => state.transactions);
  const goals = useServerStore((state) => state.goals);
  const demoMode = useServerStore((state) => state.demoMode);
  const runtimeMode = useServerStore((state) => state.runtimeMode);
  const previewMode = runtimeMode === 'ui_preview';
  const session = useServerStore((state) => state.session);
  const guardianAsk = useGuardianStore((state) => state.ask); const guardianIntelligence = useGuardianStore((state) => state.intelligence);
  const guardianStatus = useGuardianStore((state) => state.status);
  const mandates = useControlStore((state) => state.mandates);
  const chat = useUiStore((state) => state.aiChat);
  const fx = useUiStore((state) => state.fx);
  const displayCurrency = useUiStore((state) => state.displayCurrency);
  const append = useUiStore((state) => state.appendAiMessage);
  const setTyping = useUiStore((state) => state.setAiTyping);
  const setActivity = useUiStore((state) => state.setAiActivity);
  const setTypography = useUiStore((state) => state.setTypography);
  const setCurrency = useUiStore((state) => state.setCurrency);
  const activateTheme = useUiStore((state) => state.activateTheme);
  const createTheme = useUiStore((state) => state.createTheme);
  const listThemes = useUiStore((state) => state.listThemes);
  const setVoice = useUiStore((state) => state.setAiVoice);
  const setPolicyOpen = useUiStore((state) => state.setAiPolicyOpen);
  const clearChat = useUiStore((state) => state.clearAiChat);
  const [input, setInput] = useState('');
  const [voiceStatus, setVoiceStatus] = useState('');
  const feedRef = useRef(null);
  const recognitionRef = useRef(null); const explainHandledRef = useRef('');

  useEffect(() => { const node = feedRef.current; if (node) node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' }); }, [chat.messages, chat.typing]);
  useEffect(() => () => recognitionRef.current?.abort?.(), []);

  useEffect(() => {
    const topic = searchParams.get('explain'); const transactionId = searchParams.get('transactionId'); const key = `${topic || ''}:${transactionId || ''}`;
    if (!topic || !transactionId || explainHandledRef.current === key || !transactions.data) return;
    const tx = transactions.data.find((item) => item.id === transactionId); if (!tx) return; explainHandledRef.current = key;
    const intel = guardianIntelligence[transactionId]?.walletId === tx.walletId ? guardianIntelligence[transactionId] : null;
    let content = ''; const cards = [];
    if (topic === 'fee') { const b = tx.paymentBreakdown; content = b ? `The WALLET backend reported a fee of ${formatNativeMinor(b.feeMinor, b.currency)} for this transaction.${b.exchangeRate ? ` The applied exchange rate was ${b.exchangeRate.toLocaleString(undefined,{maximumFractionDigits:8})}.` : ''}${b.conversionSpreadBps !== undefined ? ` The reported FX spread/markup was ${(b.conversionSpreadBps/100).toFixed(2)}%.` : ''}` : 'The backend did not attach a fee/FX breakdown, so I cannot reconstruct or guess one.'; }
    else if (topic === 'hold') content = tx.review ? `This transaction is under server review: ${tx.review.reasonSummary}. Status: ${tx.review.status}. ${tx.review.nextExpectedStep ? `Next expected step: ${tx.review.nextExpectedStep}.` : 'The backend did not supply the next step.'}` : 'The backend did not report a hold/review for this transaction.';
    else if (topic === 'dispute') content = tx.dispute ? `This dispute is ${tx.dispute.status}. Reason: ${tx.dispute.reason}.${tx.dispute.deadlineAt ? ` Deadline: ${new Date(tx.dispute.deadlineAt).toLocaleString()}.` : ''}${tx.dispute.appealStatus ? ` Appeal: ${tx.dispute.appealStatus}.` : ''}` : 'The backend did not report a dispute for this transaction.';
    else if (topic === 'subscription') content = intel ? (intel.subscription.possible ? `Guardian sees a possible recurring-payment pattern for ${intel.merchant.canonicalName} with ${intel.subscription.confidence} confidence. This is an inference, not a confirmed authorization.` : 'Guardian has not detected a strong recurring-payment pattern for this transaction.') : 'Guardian intelligence is not available for this transaction.';
    else if (topic === 'merchant') content = intel ? `${intel.merchant.canonicalName} is classified as ${intel.merchant.primaryCategory}. ${intel.merchant.description || intel.likelyPurpose} Guardian confidence: ${intel.confidence}.` : 'Guardian has not identified this merchant yet.';
    if (content) { append({ id: `explain_${crypto.randomUUID()}`, role: 'assistant', content, createdAt: new Date().toISOString(), kind: 'explanation', cards, sources: [{ label: topic === 'merchant' || topic === 'subscription' ? 'Guardian' : 'WALLET', detail: topic === 'merchant' || topic === 'subscription' ? 'Local structured intelligence' : 'Authoritative transaction state' }], disclaimer: 'Explanation uses structured fields only. No PIN, password, biometric data, authentication token, or raw credential enters Wallet AI.' }); }
  }, [searchParams, transactions.data, guardianIntelligence, append, displayCurrency, fx.rates]);

  const submitPrompt = async (value) => {
    const prompt = String(value || '').trim();
    if (!prompt || chat.typing) return;
    append({ id: `ui_${crypto.randomUUID()}`, role: 'user', content: prompt, createdAt: new Date().toISOString(), kind: 'query' });
    setInput('');

    const casual = casualLocalReply(prompt);
    if (casual) {
      setActivity('thinking_local');
      append({ id: `local_${crypto.randomUUID()}`, role: 'assistant', content: casual, createdAt: new Date().toISOString(), kind: 'local' });
      setActivity('completed');
      return;
    }

    const action = parseLocalUiIntent(prompt);
    if (action) {
      assertWalletUiAction(action);
      setActivity(['prepare_payment','autopay_prepare_create','autopay_prepare_update','autopay_prepare_delete'].includes(action.type) ? 'awaiting_confirmation' : ['show_current_balance','autopay_list','autopay_get'].includes(action.type) ? 'checking_wallet' : 'thinking_local');
      if (action.type === 'open_view') {
        navigate(walletUiRoutes[action.target]);
        append({ id: `action_${crypto.randomUUID()}`, role: 'assistant', content: `Opened ${action.target.replaceAll('_', ' ')}.`, createdAt: new Date().toISOString(), kind: 'action', disclaimer: 'Local UI navigation only.' });
        setActivity('completed'); return;
      }
      if (action.type === 'activate_theme') {
        const requested = action.themeId.toLowerCase();
        const match = listThemes().find((item) => item.id.toLowerCase() === requested || item.name.toLowerCase() === requested);
        if (!match || !activateTheme(match.id)) { append({ id: `action_${crypto.randomUUID()}`, role: 'assistant', content: `I could not find a saved theme named “${action.themeId}”. Open Theme & Interface to create or choose one.`, createdAt: new Date().toISOString(), kind: 'unavailable' }); setActivity('unable'); return; }
        append({ id: `action_${crypto.randomUUID()}`, role: 'assistant', content: `Theme changed to ${match.name}.`, createdAt: new Date().toISOString(), kind: 'action', disclaimer: 'Theme changes are local UI preferences and do not require financial authorization.' });
        setActivity('completed'); return;
      }
      if (action.type === 'create_theme') {
        const themeId = createTheme(action.name);
        navigate('/settings?tab=theme');
        append({ id: `action_${crypto.randomUUID()}`, role: 'assistant', content: `Created and activated “${action.name}”. I opened Theme & Interface so you can safely edit its color tokens.`, createdAt: new Date().toISOString(), kind: 'action', disclaimer: `Controlled UI action ${themeId}. No CSS source files were edited and no financial authorization was required.` });
        setActivity('completed'); return;
      }
      if (action.type === 'list_themes') {
        const names = listThemes().map((item) => item.name).join(', ');
        append({ id: `action_${crypto.randomUUID()}`, role: 'assistant', content: names ? `Available themes: ${names}.` : 'No themes are available.', createdAt: new Date().toISOString(), kind: 'action', disclaimer: 'Theme metadata is local UI preference data only.' });
        setActivity('completed'); return;
      }
      if (action.type === 'change_currency') {
        if (!CURRENCY_CODES.includes(action.currency)) { append({ id: `action_${crypto.randomUUID()}`, role: 'assistant', content: `${action.currency} is not available as a WALLET display currency.`, createdAt: new Date().toISOString(), kind: 'unavailable' }); setActivity('unable'); return; }
        setCurrency(action.currency);
        append({ id: `action_${crypto.randomUUID()}`, role: 'assistant', content: `Display currency changed to ${action.currency}. This does not alter ledger or settlement currency.`, createdAt: new Date().toISOString(), kind: 'action' });
        setActivity('completed'); return;
      }
      if (action.type === 'search_transactions') {
        navigate(`/activity?search=${encodeURIComponent(action.query)}`);
        append({ id: `action_${crypto.randomUUID()}`, role: 'assistant', content: `Opened Activity and searched for “${action.query}”.`, createdAt: new Date().toISOString(), kind: 'action' });
        setActivity('completed'); return;
      }
      if (action.type === 'show_current_balance') {
        if (!wallet.data) { append({ id: `action_${crypto.randomUUID()}`, role: 'assistant', content: previewMode ? "I can't retrieve your current balance while WALLET servers are unavailable." : 'WALLET service unavailable. I cannot show a balance without authoritative wallet data.', createdAt: new Date().toISOString(), kind: 'unavailable' }); setActivity('unable'); return; }
        append({ id: `action_${crypto.randomUUID()}`, role: 'assistant', content: `Your current available balance is ${formatMinorForDisplay(wallet.data.availableBalanceMinor, wallet.data.currency, displayCurrency, fx.rates)}.`, createdAt: new Date().toISOString(), kind: 'wallet', sources: [{ label: 'WALLET', detail: 'Authoritative wallet state' }] });
        setActivity('completed'); return;
      }
      if (action.type === 'prepare_payment') {
        append({ id: `action_${crypto.randomUUID()}`, role: 'assistant', content: 'I can prepare this payment, but I cannot send it from chat. WALLET must resolve the saved contact, return an authoritative fee/source quote, then you must explicitly confirm and complete trusted verification.', createdAt: new Date().toISOString(), kind: 'action-preview', cards: [{ label: 'Send', value: `${action.currency} ${(action.amountMinor / (action.currency === 'JPY' ? 1 : 100)).toLocaleString()}` }, { label: 'To', value: action.recipientQuery }, { label: 'Fee / total', value: 'Pending WALLET quote' }, { label: 'Payment source', value: 'Pending WALLET resolution' }], disclaimer: 'Nothing has been sent. Your PIN is never requested or stored in this conversation.' });
        navigate(`/transfer/send?intentRecipient=${encodeURIComponent(action.recipientQuery)}&intentAmountMinor=${action.amountMinor}&intentCurrency=${encodeURIComponent(action.currency)}`);
        return;
      }
      if (action.type === 'set_font') { const font=BUILTIN_FONTS.find((item)=>item.fontId===action.fontId||item.label.toLowerCase()===action.fontId.toLowerCase()); if(!font){append({id:`action_${crypto.randomUUID()}`,role:'assistant',content:'That font is not in the trusted built-in list. I opened Fonts & Typography so you can choose or import it safely.',createdAt:new Date().toISOString(),kind:'action-preview'});navigate('/settings?tab=typography');setActivity('awaiting_confirmation');return;} setTypography({fontId:font.fontId,label:font.label,family:font.family,source:'builtin'});append({id:`action_${crypto.randomUUID()}`,role:'assistant',content:`Applied ${font.label} across WALLET.`,createdAt:new Date().toISOString(),kind:'action'});setActivity('completed');return; }
      if (action.type === 'autopay_list') {
        const walletId = session?.walletId || wallet.data?.walletId || ''; const desktop = desktopBridge();
        if (!walletId || !desktop?.autopay) { append({ id:`action_${crypto.randomUUID()}`, role:'assistant', content:'AutoPay is available only in the WALLET desktop app with an active wallet.', createdAt:new Date().toISOString(), kind:'unavailable' }); setActivity('unable'); return; }
        try { const rules = await desktop.autopay.list(walletId); const active = rules.filter((rule)=>!['expired'].includes(rule.status)); append({ id:`action_${crypto.randomUUID()}`, role:'assistant', content: active.length ? active.map((rule)=>`${rule.recipientDisplayName}: ${formatNativeMinor(rule.amountMinor,rule.currency)} · ${rule.status}${rule.nextDueAt?` · next ${new Date(rule.nextDueAt).toLocaleString()}`:''}`).join('\n') : 'You do not have any local AutoPay rules.', createdAt:new Date().toISOString(), kind:'wallet', sources:[{label:'WALLET AutoPay',detail:'Local scheduler state'}], disclaimer:'Payment completion remains authoritative-server state. Wallet AI cannot create or modify a rule without trusted UI confirmation.' }); setActivity('completed'); return; } catch { append({ id:`action_${crypto.randomUUID()}`, role:'assistant', content:'AutoPay local scheduler is unavailable.', createdAt:new Date().toISOString(), kind:'unavailable' }); setActivity('unable'); return; }
      }
      if (action.type === 'autopay_prepare_create') {
        append({ id:`action_${crypto.randomUUID()}`, role:'assistant', content:'I prepared the AutoPay intent and opened the trusted AutoPay screen. WALLET must resolve the recipient, show the schedule, obtain secure authorization, and receive a backend-scoped recurring authorization before the rule can be saved.', createdAt:new Date().toISOString(), kind:'action-preview', cards:[{label:'Recipient',value:action.recipientQuery},{label:'Amount',value:`${action.currency} ${(action.amountMinor/(action.currency==='JPY'?1:100)).toLocaleString()}`},{label:'Frequency',value:action.frequency}], disclaimer:'Nothing has been scheduled or sent. Your PIN/password never enters this chat.' }); navigate('/settings?tab=autopay'); setActivity('awaiting_confirmation'); return;
      }
      if (['autopay_get','autopay_prepare_update','autopay_pause','autopay_resume','autopay_prepare_delete'].includes(action.type)) {
        append({ id:`action_${crypto.randomUUID()}`, role:'assistant', content:'I can help with that AutoPay rule, but modification is completed only through the trusted AutoPay screen and authoritative WALLET service.', createdAt:new Date().toISOString(), kind:'action-preview', disclaimer:'Wallet AI cannot execute recurring financial authorization changes directly.' }); navigate('/settings?tab=autopay'); setActivity('awaiting_confirmation'); return;
      }
    }

    setTyping(true);
    try {
      const walletId = session?.walletId || wallet.data?.walletId || '';
      if (walletId && /\b(auto\s?pay|rent due|scheduled payment|next debit)\b/i.test(prompt)) {
        const desktop = desktopBridge();
        if (desktop?.autopay) {
          try { const rules = await desktop.autopay.list(walletId); const relevant = /rent/i.test(prompt) ? rules.filter((rule)=>/rent/i.test(`${rule.purpose} ${rule.description||''}`)) : rules; const upcoming = relevant.filter((rule)=>rule.nextDueAt && ['active','needs_attention'].includes(rule.status)).sort((a,b)=>Date.parse(a.nextDueAt)-Date.parse(b.nextDueAt)); const first=upcoming[0]; append({ id:`autopay_${crypto.randomUUID()}`, role:'assistant', content:first?`Your next matching AutoPay is ${first.recipientDisplayName} for ${formatNativeMinor(first.amountMinor,first.currency)} on ${new Date(first.nextDueAt).toLocaleString()}. Status: ${first.status}.`:'I could not find a matching scheduled AutoPay in local WALLET state.', createdAt:new Date().toISOString(), kind:'wallet', sources:[{label:'WALLET AutoPay',detail:'Local scheduler state'}], disclaimer:'Scheduled time is local host state; actual payment settlement is determined by the authoritative WALLET service.' }); setActivity('completed'); return; } catch {}
        }
      }
      if (chat.policy.walletAnalysis && walletId && GUARDIAN_QUERY.test(prompt) && !PUBLIC_QUERY.test(prompt)) {
        setActivity('checking_guardian');
        const guardian = await guardianAsk(walletId, prompt);
        if (guardian) {
          append({ id: `guardian_${crypto.randomUUID()}`, role: 'assistant', content: guardian.answer, createdAt: new Date().toISOString(), kind: 'guardian', cards: guardian.cards, sources: [{ label: 'Guardian', detail: 'Local deterministic intelligence' }], disclaimer: guardian.disclaimer });
          setActivity('completed'); return;
        }
      }
      setActivity(PUBLIC_QUERY.test(prompt) ? 'checking_market' : 'thinking_local');
      const result = await generateWalletAiResponse(prompt, { displayCurrency, fx, demoMode, wallet, transactions, goals, mandates });
      if (result.kind === 'general') {
        const desktop = desktopBridge();
        if (desktop) {
          try {
            const modelStatus = await desktop.ai.status();
            if (modelStatus.status === 'ready') {
              setActivity('thinking_local');
              const local = await desktop.ai.prompt(prompt);
              append({ id: `gguf_${crypto.randomUUID()}`, role: 'assistant', content: local.content, createdAt: new Date().toISOString(), kind: 'local', sources: [{ label: 'Wallet AI', detail: 'Local GGUF model' }], disclaimer: 'Local model output has no payment, ledger, authentication, or PIN/password authority.' });
              setActivity('completed'); return;
            }
          } catch { /* truthful deterministic fallback below */ }
        }
      }
      append(result); setActivity(result.kind === 'unavailable' ? 'unable' : 'completed');
    } finally { setTyping(false); }
  };

  const startVoice = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { setVoiceStatus('Voice recognition is not supported by this browser build.'); setVoice(false); return; }
    if (recognitionRef.current) { recognitionRef.current.stop(); recognitionRef.current = null; setVoice(false); setVoiceStatus(''); return; }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US'; recognition.interimResults = true; recognition.continuous = false;
    recognition.onstart = () => { setVoice(true); setVoiceStatus('Listening…'); };
    recognition.onresult = (event) => { const transcript = Array.from(event.results).map((result) => result[0]?.transcript || '').join(' ').trim(); setInput(transcript); if (event.results[event.results.length - 1]?.isFinal) setVoiceStatus('Voice captured. Review or send.'); };
    recognition.onerror = (event) => setVoiceStatus(`Voice input unavailable: ${event.error || 'recognition error'}.`);
    recognition.onend = () => { recognitionRef.current = null; setVoice(false); };
    recognitionRef.current = recognition; recognition.start();
  };

  return <section className={`wallet-ai-chat ${compact ? 'compact' : 'full'}`}>
    <header className="ai-chat-head"><div className="ai-identity"><span className={`ai-orb ${chat.typing ? 'thinking' : ''}`}><Bot size={21} /></span><div><strong>{title}</strong><small><i />{subtitle}</small></div></div><div className="ai-chat-head-actions"><DemoBadge compact /><WalletModelStatus compact /><span className="ai-live-badge ready"><i />Wallet AI LOCAL</span><span className={`ai-live-badge ${guardianStatus}`}><i />Guardian {guardianStatus === 'ready' ? 'READY' : guardianStatus.replaceAll('_', ' ')}</span><span className="ai-live-badge"><i />Market data ON DEMAND</span><span className={`ai-activity-state ${chat.activity}`}><i />{ACTIVITY_LABELS[chat.activity]}</span><button className="ai-clear-button" aria-label="Clear conversation" title="Clear conversation" onClick={clearChat}><Trash2 size={16} /><span>Clear conversation</span></button><button aria-label="Guardian policy" className={chat.policyOpen ? 'active' : ''} onClick={() => { if (!chat.policyOpen) dismissTransientUi('open-ai-policy'); setPolicyOpen(!chat.policyOpen); }}><Settings2 size={17} /></button></div></header>
    <PolicyPanel compact={compact} />
    <div className="ai-quick-prompts">{QUICK_PROMPTS.map((prompt) => <button key={prompt} disabled={chat.typing} onClick={() => void submitPrompt(prompt)}>{prompt}</button>)}</div>
    <div className="ai-chat-feed" ref={feedRef} aria-live="polite">{chat.messages.map((message) => <MessageCard key={message.id} message={message} user={user} liveData={chat.policy.liveData} />)}{chat.typing && <article className="ai-message assistant typing"><div className="ai-message-avatar guardian"><Bot size={18} /></div><div className="ai-message-body"><header><strong>Wallet AI</strong><span>{ACTIVITY_LABELS[chat.activity]}</span></header><div className="typing-dots"><i /><i /><i /></div></div></article>}</div>
    <footer className="ai-composer-zone">{voiceStatus && <div className="ai-voice-status"><Volume2 size={13} />{voiceStatus}</div>}<form className="ai-composer" onSubmit={(event) => { event.preventDefault(); void submitPrompt(input); }}><button type="button" className={chat.voiceEnabled ? 'listening' : ''} onClick={startVoice} aria-label={chat.voiceEnabled ? 'Stop voice input' : 'Start voice input'}>{chat.voiceEnabled ? <MicOff size={18} /> : <Mic size={18} />}</button><textarea rows="1" value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void submitPrompt(input); } }} placeholder="Ask Guardian about spending, merchants, subscriptions, unusual payments, or public reference data…" /><button className="send" type="submit" disabled={!input.trim() || chat.typing} aria-label="Send query"><Send size={18} /></button></form><small>Session-only conversation. Safe UI actions are whitelisted; financial actions require preview + trusted WALLET verification.</small></footer>
  </section>;
}
