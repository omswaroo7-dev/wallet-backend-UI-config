import type { WalletUiAction } from '@/ai/uiActions';

export function parseLocalUiIntent(prompt: string): WalletUiAction | null {
  const text = prompt.trim(); const lower = text.toLowerCase();
  if (/^(open|show|go to)\s+(my\s+)?activity\b/.test(lower)) return { type: 'open_view', target: 'activity' };
  if (/^(open|show|go to)\s+guardian\b/.test(lower)) return { type: 'open_view', target: 'guardian' };
  if (/^(open|show|go to)\s+(goal vaults|goals|savings)\b/.test(lower)) return { type: 'open_view', target: 'goal_vaults' };
  if (/^(open|show|go to)\s+(fonts?|typography|font settings|typography settings)\b/.test(lower)) return { type: 'open_view', target: 'typography_settings' };
  if (/^(open|show|go to)\s+(theme|themes|theme settings)\b/.test(lower)) return { type: 'open_view', target: 'theme_settings' };
  if (/^(open|show|go to)\s+wallet\b/.test(lower)) return { type: 'open_view', target: 'wallet' };
  if (/^(open|show|go to)\s+(autopay|auto pay)\b/.test(lower)) return { type: 'open_view', target: 'autopay_settings' };
  if (/^(open|show|go to)\s+settings\b/.test(lower)) return { type: 'open_view', target: 'settings' };
  if (/^(show|what(?:'s| is))\s+(my\s+)?(current\s+)?balance\b/.test(lower)) return { type: 'show_current_balance' };
  const font = text.match(/^(?:change|set|switch)\s+(?:the\s+)?font\s+(?:to\s+)?(.+)$/i);
  if (font) return { type: 'set_font', fontId: font[1].trim().slice(0, 80) };
  const theme = text.match(/^(?:change|set|switch)\s+(?:the\s+)?theme\s+(?:to\s+)?(.+)$/i);
  if (theme) return { type: 'activate_theme', themeId: theme[1].trim().slice(0, 64) };
  const createTheme = text.match(/^create\s+(?:a\s+)?(?:custom\s+)?theme(?:\s+(?:named|called))?\s+(.+)$/i);
  if (createTheme) return { type: 'create_theme', name: createTheme[1].trim().slice(0, 48) };
  if (/^(?:list|show)\s+(?:my\s+)?(?:saved\s+)?themes[?.!\s]*$/i.test(text)) return { type: 'list_themes' };
  const currency = text.match(/^(?:change|set|switch)\s+(?:display\s+)?currency\s+(?:to\s+)?([A-Za-z]{3})$/i);
  if (currency) return { type: 'change_currency', currency: currency[1].toUpperCase() };
  const search = text.match(/^(?:search|find)\s+(?:my\s+)?transactions?\s+(?:for\s+)?(.+)$/i);
  if (search) return { type: 'search_transactions', query: search[1].trim().slice(0, 160) };
  if (/^(show|list)\s+(my\s+)?auto\s?pays?[?.!\s]*$/i.test(text)) return { type: 'autopay_list' };
  const autopay = text.replaceAll(',', '').match(/^prepare\s+(?:an?\s+)?auto\s?pay\s+to\s+(.+?)\s+for\s+([₹$€£¥]?\s*\d+(?:\.\d+)?)\s+(?:every\s+)?(week|month)$/i);
  if (autopay) { const raw=autopay[2].replace(/\s/g,''); const amount=Number(raw.replace(/[^0-9.]/g,'')); const symbol=raw[0]; const cur=symbol==='₹'?'INR':symbol==='€'?'EUR':symbol==='£'?'GBP':symbol==='¥'?'JPY':'USD'; if(Number.isFinite(amount)&&amount>0) return {type:'autopay_prepare_create',recipientQuery:autopay[1].trim().slice(0,320),amountMinor:Math.round(amount*(cur==='JPY'?1:100)),currency:cur,frequency:autopay[3].toLowerCase()==='week'?'weekly':'monthly'}; }
  const send = text.replaceAll(',', '').match(/^send\s+([₹$€£¥]?\s*\d+(?:\.\d+)?)\s+(?:to\s+)(.+)$/i);
  if (send) {
    const raw = send[1].replace(/\s/g, ''); const amount = Number(raw.replace(/[^0-9.]/g, '')); const symbol = raw[0]; const currency = symbol === '₹' ? 'INR' : symbol === '€' ? 'EUR' : symbol === '£' ? 'GBP' : symbol === '¥' ? 'JPY' : 'USD';
    if (Number.isFinite(amount) && amount > 0) return { type: 'prepare_payment', recipientQuery: send[2].trim().slice(0, 320), amountMinor: Math.round(amount * (currency === 'JPY' ? 1 : 100)), currency };
  }
  return null;
}

export function casualLocalReply(prompt: string): string | null {
  const text = prompt.trim().toLowerCase();
  if (/^(hi|hey|hello|yo|hiya)[!.?\s]*$/.test(text)) return 'Hi. What can I do for you?';
  if (/^(what('?s| is) your name|who are you)[?.!\s]*$/.test(text)) return 'My name is Wallet AI.';
  if (/^(thanks|thank you|thx)[!.?\s]*$/.test(text)) return 'You’re welcome.';
  return null;
}
