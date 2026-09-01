import { create } from 'zustand';
import { themeBridge, networkBridge } from '@/lib/bridge.js';
import { BRAND_THEME_ID, themes } from '@/data/themes.js';
import { CURRENCY_CODES, FALLBACK_USD_RATES, fetchGlobalUsdRates } from '@/lib/currencyEngine.js';
import { normalizeTypographyPreference, TYPOGRAPHY_DEFAULT } from '@/lib/typographyEngine.js';
import { createSavedTheme, DEFAULT_CUSTOM_TOKENS, getThemeDisplayName, isBuiltInTheme, normalizeThemePreference, normalizeThemeTokens, type SavedCustomTheme, type ThemePreferenceV4, type ThemeTokens } from '@/themes/themeModel';

export type { SavedCustomTheme, ThemePreferenceV4, ThemeTokens } from '@/themes/themeModel';

export interface FxState {
  base: 'USD'; rates: Record<string, number>; rateDate: string; providerUpdatedAt: string; fetchedAt: string; source: string; attribution: string; cached: boolean; unavailable: string[]; coverageCount: number; status: 'idle' | 'loading' | 'ready' | 'error'; error: string;
}

export interface AiMessage {
  id: string; role: 'user' | 'assistant'; content: string; createdAt: string; kind?: string;
  cards?: Array<{ label: string; value: string; tone?: string; sparkline?: number[] }>;
  sources?: Array<{ label: string; detail?: string }>;
  disclaimer?: string;
  market?: { mode: 'quote' | 'comparison' | 'history'; quotes: Array<Record<string, unknown>> };
}
export interface TypographyPreference { fontId:string; label:string; family:string; source:'builtin'|'imported'|'downloaded'; scale:number; weight:number; }

export interface AiPolicy { liveData: boolean; walletAnalysis: boolean; allowExecution: false; maxAutonomousSpendMinor: 0; }
export interface PrivacyPreferences { merchantIntelligenceEnabled: boolean; personalizedRecommendations: boolean; marketingCommunications: boolean; optionalAnalytics: boolean; crashDiagnostics: boolean; }
export type AiActivity = 'idle' | 'thinking_local' | 'checking_wallet' | 'checking_guardian' | 'researching_company' | 'checking_market' | 'awaiting_confirmation' | 'completed' | 'unable';

export interface UiState {
  hydrated: boolean;
  theme: ThemePreferenceV4;
  typography: TypographyPreference;
  displayCurrency: string;
  guardianResearchEnabled: boolean;
  privacy: PrivacyPreferences;
  fx: FxState;
  aiChat: { messages: AiMessage[]; typing: boolean; activity: AiActivity; voiceEnabled: boolean; policyOpen: boolean; policy: AiPolicy; lastQueryAt: string; };
  hydrate(): Promise<void>;
  setCurrency(currency: string): void;
  setTypography(patch: Partial<TypographyPreference>): void;
  resetTypography(): void;
  setGuardianResearchEnabled(enabled: boolean): void;
  updatePrivacy(patch: Partial<PrivacyPreferences>): void;
  refreshFx(force?: boolean): Promise<FxState>;
  activateTheme(themeId: string): boolean;
  setThemePreset(themeId: string): void;
  createTheme(name: string, tokens?: Partial<ThemeTokens>): string;
  updateTheme(themeId: string, patch: Partial<ThemeTokens>): boolean;
  renameTheme(themeId: string, name: string): boolean;
  duplicateTheme(themeId: string): string | null;
  deleteTheme(themeId: string): boolean;
  resetCustomTheme(themeId: string): boolean;
  moveCustomTheme(themeId: string, direction: -1 | 1): void;
  restoreBuiltInThemes(): void;
  listThemes(): Array<{ id: string; name: string; kind: 'builtin' | 'custom' }>;
  appendAiMessage(message: AiMessage): void;
  setAiTyping(typing: boolean): void;
  setAiActivity(activity: AiActivity): void;
  toggleAiVoice(): void;
  setAiVoice(enabled: boolean): void;
  setAiPolicyOpen(open: boolean): void;
  updateAiPolicy(patch: Partial<Pick<AiPolicy, 'liveData' | 'walletAnalysis'>>): void;
  clearAiChat(): void;
}

const nowIso = () => new Date().toISOString();
const cleanCurrency = (value: unknown, fallback = 'USD'): string => { const code = String(value ?? '').trim().toUpperCase(); return CURRENCY_CODES.includes(code) ? code : fallback; };
const cleanThemeName = (value: string, fallback = 'Custom Theme') => String(value || '').trim().replace(/\s+/g, ' ').slice(0, 48) || fallback;
const defaultTheme = (): ThemePreferenceV4 => normalizeThemePreference({ schemaVersion: 4, activeThemeId: BRAND_THEME_ID, customThemes: [], userSelected: false, manualChangeAt: '' });
const persistTheme = (theme: ThemePreferenceV4) => { void themeBridge.save(theme); };

const defaultMessages = (): AiMessage[] => [{
  id: 'wallet-ai-welcome', role: 'assistant', createdAt: nowIso(), kind: 'welcome',
  content: 'Wallet AI is a local, session-only control surface. Personal financial answers require authoritative WALLET or Guardian data; financial actions always require an explicit preview and trusted verification.',
  cards: [], sources: [], disclaimer: 'Conversation context is temporary and is cleared when you choose Clear conversation.',
}];

const initialFx: FxState = { base: 'USD', rates: { ...FALLBACK_USD_RATES }, rateDate: '', providerUpdatedAt: '', fetchedAt: '', source: 'Not loaded', attribution: '', cached: false, unavailable: CURRENCY_CODES.filter((code) => code !== 'USD'), coverageCount: 1, status: 'idle', error: '' };
const UI_PREFS_KEY = 'wallet-ui-preferences-v1';
const readUiPrefs = (): { displayCurrency?: unknown; guardianResearchEnabled?: unknown; privacy?: unknown; typography?: unknown } => {
  try { return JSON.parse(window.localStorage.getItem(UI_PREFS_KEY) || '{}') as { displayCurrency?: unknown; guardianResearchEnabled?: unknown; privacy?: unknown; typography?: unknown }; } catch { return {}; }
};
const writeUiPrefs = (patch: { displayCurrency?: string; guardianResearchEnabled?: boolean; privacy?: PrivacyPreferences; typography?: TypographyPreference }) => { window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify({ ...readUiPrefs(), ...patch })); };
const defaultPrivacy = (): PrivacyPreferences => ({ merchantIntelligenceEnabled: true, personalizedRecommendations: false, marketingCommunications: false, optionalAnalytics: false, crashDiagnostics: false });
const normalizePrivacy = (value: unknown): PrivacyPreferences => {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value as Partial<PrivacyPreferences> : {};
  const defaults = defaultPrivacy();
  return { merchantIntelligenceEnabled: typeof raw.merchantIntelligenceEnabled === 'boolean' ? raw.merchantIntelligenceEnabled : defaults.merchantIntelligenceEnabled, personalizedRecommendations: typeof raw.personalizedRecommendations === 'boolean' ? raw.personalizedRecommendations : false, marketingCommunications: typeof raw.marketingCommunications === 'boolean' ? raw.marketingCommunications : false, optionalAnalytics: typeof raw.optionalAnalytics === 'boolean' ? raw.optionalAnalytics : false, crashDiagnostics: typeof raw.crashDiagnostics === 'boolean' ? raw.crashDiagnostics : false };
};
let fxRefreshPromise: Promise<FxState> | null = null;

export const useUiStore = create<UiState>((set, get) => ({
  hydrated: false,
  theme: defaultTheme(),
  typography: normalizeTypographyPreference(TYPOGRAPHY_DEFAULT) as TypographyPreference,
  displayCurrency: 'USD',
  guardianResearchEnabled: false,
  privacy: defaultPrivacy(),
  fx: initialFx,
  aiChat: { messages: defaultMessages(), typing: false, activity: 'idle', voiceEnabled: false, policyOpen: false, policy: { liveData: true, walletAnalysis: true, allowExecution: false, maxAutonomousSpendMinor: 0 }, lastQueryAt: '' },

  async hydrate() {
    const theme = normalizeThemePreference(await themeBridge.load().catch(() => ({})));
    const prefs = readUiPrefs();
    const currency = cleanCurrency(prefs.displayCurrency, 'USD');
    const guardianResearchEnabled = typeof prefs.guardianResearchEnabled === 'boolean' ? prefs.guardianResearchEnabled : false;
    const privacy = normalizePrivacy(prefs.privacy);
    const typographyInput = prefs.typography && typeof prefs.typography === 'object' ? prefs.typography : {};
    const typography = normalizeTypographyPreference(typographyInput) as TypographyPreference;
    set({ hydrated: true, theme, typography, displayCurrency: currency, guardianResearchEnabled, privacy });
    persistTheme(theme);
  },

  setTypography(patch) { const next=normalizeTypographyPreference({ ...get().typography, ...patch }) as TypographyPreference; set({ typography:next }); writeUiPrefs({ typography:next }); },
  resetTypography() { const next=normalizeTypographyPreference(TYPOGRAPHY_DEFAULT) as TypographyPreference; set({ typography:next }); writeUiPrefs({ typography:next }); },

  setCurrency(currency) { const next = cleanCurrency(currency, get().displayCurrency); set({ displayCurrency: next }); writeUiPrefs({ displayCurrency: next }); },
  setGuardianResearchEnabled(enabled) { const next = Boolean(enabled); set({ guardianResearchEnabled: next }); writeUiPrefs({ guardianResearchEnabled: next }); },
  updatePrivacy(patch) { const next = { ...get().privacy, ...Object.fromEntries(Object.entries(patch).filter(([, value]) => typeof value === 'boolean')) } as PrivacyPreferences; set({ privacy: next }); writeUiPrefs({ privacy: next }); },

  async refreshFx(force = false) {
    const current = get().fx; const age = current.fetchedAt ? Date.now() - new Date(current.fetchedAt).getTime() : Infinity;
    if (!force && current.fetchedAt && age < 15 * 60 * 1000) return current;
    if (fxRefreshPromise) return fxRefreshPromise;
    set({ fx: { ...current, status: 'loading', error: '' } });
    fxRefreshPromise = fetchGlobalUsdRates((url: string) => networkBridge.fetchJson(url)).then((result: Omit<FxState, 'status' | 'error'> & { error?: string }) => { const next: FxState = { ...result, status: result.error ? 'error' : 'ready', error: String(result.error ?? '') }; set({ fx: next }); return next; }).finally(() => { fxRefreshPromise = null; });
    return fxRefreshPromise;
  },

  activateTheme(themeId) {
    const current = get().theme;
    if (!isBuiltInTheme(themeId) && !current.customThemes.some((theme) => theme.id === themeId)) return false;
    const next = normalizeThemePreference({ ...current, activeThemeId: themeId, userSelected: true, manualChangeAt: nowIso() });
    set({ theme: next }); persistTheme(next); return true;
  },
  setThemePreset(themeId) { get().activateTheme(themeId); },
  createTheme(name, tokens = {}) {
    const saved = createSavedTheme(cleanThemeName(name), normalizeThemeTokens(tokens, DEFAULT_CUSTOM_TOKENS));
    const current = get().theme;
    const next = normalizeThemePreference({ ...current, activeThemeId: saved.id, customThemes: [...current.customThemes, saved], userSelected: true, manualChangeAt: nowIso() });
    set({ theme: next }); persistTheme(next); return saved.id;
  },
  updateTheme(themeId, patch) {
    const current = get().theme; let changed = false;
    const customThemes = current.customThemes.map((theme) => { if (theme.id !== themeId) return theme; changed = true; return { ...theme, tokens: normalizeThemeTokens({ ...theme.tokens, ...patch }, theme.tokens), updatedAt: nowIso() }; });
    if (!changed) return false;
    const next = normalizeThemePreference({ ...current, customThemes, activeThemeId: themeId, userSelected: true, manualChangeAt: nowIso() });
    set({ theme: next }); persistTheme(next); return true;
  },
  renameTheme(themeId, name) {
    const current = get().theme; let changed = false; const clean = cleanThemeName(name);
    const customThemes = current.customThemes.map((theme) => { if (theme.id !== themeId) return theme; changed = true; return { ...theme, name: clean, updatedAt: nowIso() }; });
    if (!changed) return false; const next = { ...current, customThemes, manualChangeAt: nowIso() }; set({ theme: next }); persistTheme(next); return true;
  },
  duplicateTheme(themeId) {
    const source = get().theme.customThemes.find((theme) => theme.id === themeId); if (!source) return null;
    const saved = createSavedTheme(`${source.name} Copy`, source.tokens); const current = get().theme; const next = normalizeThemePreference({ ...current, activeThemeId: saved.id, customThemes: [...current.customThemes, saved], userSelected: true, manualChangeAt: nowIso() });
    set({ theme: next }); persistTheme(next); return saved.id;
  },
  deleteTheme(themeId) {
    const current = get().theme; if (!current.customThemes.some((theme) => theme.id === themeId)) return false;
    const customThemes = current.customThemes.filter((theme) => theme.id !== themeId); const activeThemeId = current.activeThemeId === themeId ? BRAND_THEME_ID : current.activeThemeId;
    const next = normalizeThemePreference({ ...current, customThemes, activeThemeId, userSelected: true, manualChangeAt: nowIso() }); set({ theme: next }); persistTheme(next); return true;
  },
  resetCustomTheme(themeId) { return get().updateTheme(themeId, DEFAULT_CUSTOM_TOKENS); },
  moveCustomTheme(themeId, direction) {
    const current = get().theme; const index = current.customThemes.findIndex((theme) => theme.id === themeId); if (index < 0) return;
    const target = index + direction; if (target < 0 || target >= current.customThemes.length) return;
    const customThemes = [...current.customThemes]; [customThemes[index], customThemes[target]] = [customThemes[target], customThemes[index]];
    const next = { ...current, customThemes, manualChangeAt: nowIso() }; set({ theme: next }); persistTheme(next);
  },
  restoreBuiltInThemes() { const current = get().theme; const next = normalizeThemePreference({ ...current, activeThemeId: BRAND_THEME_ID, userSelected: true, manualChangeAt: nowIso() }); set({ theme: next }); persistTheme(next); },
  listThemes() { const current = get().theme; return [
    ...themes.map((theme) => ({ id: theme.id, name: theme.name, kind: 'builtin' as const })),
    ...current.customThemes.map((theme) => ({ id: theme.id, name: theme.name, kind: 'custom' as const })),
  ]; },

  appendAiMessage(message) { set((state) => ({ aiChat: { ...state.aiChat, messages: [...state.aiChat.messages, message].slice(-80), lastQueryAt: message.role === 'user' ? nowIso() : state.aiChat.lastQueryAt } })); },
  setAiTyping(typing) { set((state) => ({ aiChat: { ...state.aiChat, typing } })); },
  setAiActivity(activity) { set((state) => ({ aiChat: { ...state.aiChat, activity } })); },
  toggleAiVoice() { set((state) => ({ aiChat: { ...state.aiChat, voiceEnabled: !state.aiChat.voiceEnabled } })); },
  setAiVoice(enabled) { set((state) => ({ aiChat: { ...state.aiChat, voiceEnabled: enabled } })); },
  setAiPolicyOpen(open) { set((state) => ({ aiChat: { ...state.aiChat, policyOpen: open } })); },
  updateAiPolicy(patch) { set((state) => ({ aiChat: { ...state.aiChat, policy: { ...state.aiChat.policy, ...patch, allowExecution: false, maxAutonomousSpendMinor: 0 } } })); },
  clearAiChat() { set((state) => ({ aiChat: { ...state.aiChat, messages: defaultMessages(), typing: false, activity: 'idle', lastQueryAt: '' } })); },
}));

export function activeThemeName(state: ThemePreferenceV4): string { return getThemeDisplayName(state); }
