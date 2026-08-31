import type { ThemeTokens } from '../themes/themeModel';

export type WalletViewTarget = 'home' | 'activity' | 'guardian' | 'goal_vaults' | 'wallet_ai' | 'wallet' | 'settings' | 'theme_settings' | 'autopay_settings' | 'typography_settings';
export type HighRiskActionType = 'prepare_payment' | 'request_withdrawal' | 'prepare_investment_order' | 'change_sensitive_setting' | 'remove_payment_method' | 'autopay_prepare_create' | 'autopay_prepare_update' | 'autopay_prepare_delete';

export type WalletUiAction =
  | { type: 'open_view'; target: WalletViewTarget }
  | { type: 'activate_theme'; themeId: string }
  | { type: 'set_font'; fontId: string }
  | { type: 'create_theme'; name: string; tokens?: Partial<ThemeTokens> }
  | { type: 'update_theme'; themeId: string; name?: string; tokens?: Partial<ThemeTokens> }
  | { type: 'delete_theme'; themeId: string }
  | { type: 'list_themes' }
  | { type: 'change_currency'; currency: string }
  | { type: 'search_transactions'; query: string }
  | { type: 'open_merchant'; merchantId: string }
  | { type: 'show_current_balance' }
  | { type: 'prepare_payment'; recipientQuery: string; amountMinor: number; currency: string; note?: string }
  | { type: 'request_withdrawal'; amountMinor: number; currency: string }
  | { type: 'prepare_investment_order'; symbol: string; side: 'buy' | 'sell'; quantity?: number; amountMinor?: number; currency?: string }
  | { type: 'change_sensitive_setting'; setting: string }
  | { type: 'remove_payment_method'; paymentMethodId: string }
  | { type: 'autopay_list' }
  | { type: 'autopay_get'; ruleId: string }
  | { type: 'autopay_prepare_create'; recipientQuery: string; amountMinor: number; currency: string; frequency: 'weekly'|'monthly' }
  | { type: 'autopay_prepare_update'; ruleId: string }
  | { type: 'autopay_pause'; ruleId: string }
  | { type: 'autopay_resume'; ruleId: string }
  | { type: 'autopay_prepare_delete'; ruleId: string };

export type UiActionDisposition = 'safe_ui' | 'financial_preview' | 'trusted_verification';

const HIGH_RISK = new Set<WalletUiAction['type']>(['prepare_payment', 'request_withdrawal', 'prepare_investment_order', 'change_sensitive_setting', 'remove_payment_method', 'autopay_prepare_create', 'autopay_prepare_update', 'autopay_prepare_delete']);
const VIEW_TARGETS = new Set<WalletViewTarget>(['home', 'activity', 'guardian', 'goal_vaults', 'wallet_ai', 'wallet', 'settings', 'theme_settings', 'autopay_settings', 'typography_settings']);
const THEME_KEYS = new Set<keyof ThemeTokens>(['background', 'backgroundSecondary', 'surface', 'text', 'textSecondary', 'accent', 'border', 'selection', 'selectionText', 'buttonHover', 'success', 'warning', 'danger']);

export function dispositionForAction(action: WalletUiAction): UiActionDisposition {
  return HIGH_RISK.has(action.type) ? 'financial_preview' : 'safe_ui';
}

export function requiresTrustedVerification(action: WalletUiAction): boolean {
  return HIGH_RISK.has(action.type);
}

export const walletUiRoutes: Record<WalletViewTarget, string> = {
  home: '/dashboard', activity: '/activity', guardian: '/guardian', goal_vaults: '/savings', wallet_ai: '/wallet-ai', wallet: '/wallet', settings: '/settings', theme_settings: '/settings?tab=theme', autopay_settings: '/settings?tab=autopay', typography_settings: '/settings?tab=typography',
};

function recordOf(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('UI action must be an object.');
  return value as Record<string, unknown>;
}

function boundedString(value: unknown, field: string, max = 320): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${field} is invalid.`);
  return value.trim();
}

function currency(value: unknown): string {
  const code = boundedString(value, 'currency', 3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) throw new Error('currency is invalid.');
  return code;
}

function positiveMinor(value: unknown, field = 'amountMinor'): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) throw new Error(`${field} must be a positive integer.`);
  return value;
}

function validateTokens(value: unknown): void {
  if (value === undefined) return;
  const tokens = recordOf(value);
  for (const [key, token] of Object.entries(tokens)) {
    if (!THEME_KEYS.has(key as keyof ThemeTokens) || typeof token !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(token)) throw new Error('Theme tokens must use whitelisted six-digit hex color fields.');
  }
}

export function assertWalletUiAction(value: unknown): asserts value is WalletUiAction {
  const action = recordOf(value);
  const type = boundedString(action.type, 'type', 64);
  switch (type) {
    case 'open_view':
      if (!VIEW_TARGETS.has(action.target as WalletViewTarget)) throw new Error('View target is not whitelisted.');
      return;
    case 'activate_theme': boundedString(action.themeId, 'themeId', 128); return;
    case 'set_font': boundedString(action.fontId, 'fontId', 80); return;
    case 'create_theme': boundedString(action.name, 'name', 48); validateTokens(action.tokens); return;
    case 'update_theme': boundedString(action.themeId, 'themeId', 128); if (action.name !== undefined) boundedString(action.name, 'name', 48); validateTokens(action.tokens); return;
    case 'delete_theme': boundedString(action.themeId, 'themeId', 128); return;
    case 'list_themes':
    case 'show_current_balance': return;
    case 'change_currency': currency(action.currency); return;
    case 'search_transactions': boundedString(action.query, 'query', 160); return;
    case 'open_merchant': boundedString(action.merchantId, 'merchantId', 320); return;
    case 'prepare_payment': positiveMinor(action.amountMinor); currency(action.currency); boundedString(action.recipientQuery, 'recipientQuery', 320); if (action.note !== undefined && (typeof action.note !== 'string' || action.note.length > 500)) throw new Error('note is invalid.'); return;
    case 'request_withdrawal': positiveMinor(action.amountMinor); currency(action.currency); return;
    case 'prepare_investment_order': boundedString(action.symbol, 'symbol', 32); if (action.side !== 'buy' && action.side !== 'sell') throw new Error('side is invalid.'); if (action.quantity !== undefined && (typeof action.quantity !== 'number' || !Number.isFinite(action.quantity) || action.quantity <= 0)) throw new Error('quantity is invalid.'); if (action.amountMinor !== undefined) positiveMinor(action.amountMinor); if (action.currency !== undefined) currency(action.currency); return;
    case 'change_sensitive_setting': boundedString(action.setting, 'setting', 128); return;
    case 'remove_payment_method': boundedString(action.paymentMethodId, 'paymentMethodId', 320); return;
    case 'autopay_list': return;
    case 'autopay_get':
    case 'autopay_prepare_update':
    case 'autopay_pause':
    case 'autopay_resume':
    case 'autopay_prepare_delete': boundedString(action.ruleId, 'ruleId', 256); return;
    case 'autopay_prepare_create': boundedString(action.recipientQuery, 'recipientQuery', 320); positiveMinor(action.amountMinor); currency(action.currency); if (action.frequency !== 'weekly' && action.frequency !== 'monthly') throw new Error('frequency is invalid.'); return;
    default: throw new Error('UI action is not whitelisted.');
  }
}
