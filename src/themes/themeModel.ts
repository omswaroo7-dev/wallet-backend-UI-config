import { BRAND_THEME_ID, getTheme, themes } from '../data/themes.js';

export interface ThemeTokens {
  background: string;
  backgroundSecondary: string;
  surface: string;
  text: string;
  textSecondary: string;
  accent: string;
  border: string;
  selection: string;
  selectionText: string;
  buttonHover: string;
  success: string;
  warning: string;
  danger: string;
}

export interface SavedCustomTheme {
  id: string;
  kind: 'custom';
  name: string;
  tokens: ThemeTokens;
  createdAt: string;
  updatedAt: string;
}

export interface ThemePreferenceV4 {
  schemaVersion: 4;
  activeThemeId: string;
  customThemes: SavedCustomTheme[];
  userSelected: boolean;
  manualChangeAt: string;
}

export const THEME_STORAGE_VERSION = 4 as const;
export const builtInThemeIds = new Set(themes.map((theme) => theme.id));

const cleanHex = (value: unknown, fallback: string): string => /^#[0-9a-fA-F]{6}$/.test(String(value ?? '')) ? String(value).toUpperCase() : fallback;
const cleanName = (value: unknown, fallback = 'Custom Theme') => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 48) || fallback;
const nowIso = () => new Date().toISOString();

export function builtInToTokens(themeId = BRAND_THEME_ID): ThemeTokens {
  const theme = getTheme(themeId);
  return {
    background: theme.bg,
    backgroundSecondary: theme.card,
    surface: theme.box || theme.card,
    text: theme.text,
    textSecondary: theme.muted,
    accent: theme.gui || theme.accent,
    border: theme.border || theme.muted,
    selection: theme.selection || theme.accent,
    selectionText: theme.selectionText || theme.text,
    buttonHover: theme.hover || theme.accent,
    success: theme.success || '#10B981',
    warning: '#F59E0B',
    danger: theme.danger || '#EF4444',
  };
}

export const DEFAULT_CUSTOM_TOKENS: ThemeTokens = builtInToTokens(BRAND_THEME_ID);

export function normalizeThemeTokens(input: Partial<ThemeTokens> | null | undefined, fallback: ThemeTokens = DEFAULT_CUSTOM_TOKENS): ThemeTokens {
  const source = input || {};
  return {
    background: cleanHex(source.background, fallback.background),
    backgroundSecondary: cleanHex(source.backgroundSecondary, fallback.backgroundSecondary),
    surface: cleanHex(source.surface, fallback.surface),
    text: cleanHex(source.text, fallback.text),
    textSecondary: cleanHex(source.textSecondary, fallback.textSecondary),
    accent: cleanHex(source.accent, fallback.accent),
    border: cleanHex(source.border, fallback.border),
    selection: cleanHex(source.selection, fallback.selection),
    selectionText: cleanHex(source.selectionText, fallback.selectionText),
    buttonHover: cleanHex(source.buttonHover, fallback.buttonHover),
    success: cleanHex(source.success, fallback.success),
    warning: cleanHex(source.warning, fallback.warning),
    danger: cleanHex(source.danger, fallback.danger),
  };
}

export function createSavedTheme(name: string, tokens: Partial<ThemeTokens> = {}, id = `custom-${crypto.randomUUID()}`): SavedCustomTheme {
  const stamp = nowIso();
  return { id, kind: 'custom', name: cleanName(name), tokens: normalizeThemeTokens(tokens), createdAt: stamp, updatedAt: stamp };
}

function migrateLegacyCustom(input: Record<string, unknown>): SavedCustomTheme | null {
  const legacy = input.custom as Record<string, unknown> | undefined;
  if (!legacy || typeof legacy !== 'object') return null;
  const value = (key: string): string | undefined => typeof legacy[key] === 'string' ? legacy[key] as string : undefined;
  const tokens = normalizeThemeTokens({
    background: value('background'),
    backgroundSecondary: value('card'),
    surface: value('card'),
    text: value('text'),
    textSecondary: undefined,
    accent: value('accent'),
    border: value('border'),
    selection: value('selection'),
    selectionText: value('selectionText'),
    buttonHover: value('accent'),
    success: undefined,
    warning: undefined,
    danger: undefined,
  });
  return createSavedTheme('My Custom Theme', tokens, 'custom-migrated');
}

export function normalizeThemePreference(input: unknown): ThemePreferenceV4 {
  const source = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const customThemes: SavedCustomTheme[] = Array.isArray(source.customThemes)
    ? source.customThemes.slice(0, 64).map((raw: unknown, index: number) => {
        const item = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
        return {
          id: typeof item.id === 'string' && item.id.startsWith('custom-') ? item.id : `custom-imported-${index}`,
          kind: 'custom' as const,
          name: cleanName(item.name, `Custom Theme ${index + 1}`),
          tokens: normalizeThemeTokens(item.tokens && typeof item.tokens === 'object' ? item.tokens as Partial<ThemeTokens> : undefined),
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
          updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : nowIso(),
        };
      })
    : [];

  if (!customThemes.length) {
    const migrated = migrateLegacyCustom(source);
    if (migrated && source.activeTheme === 'custom') customThemes.push(migrated);
  }

  const requested = typeof source.activeThemeId === 'string' ? source.activeThemeId : typeof source.activeTheme === 'string' ? source.activeTheme : BRAND_THEME_ID;
  const migratedActive = requested === 'custom' && customThemes.length ? customThemes[0].id : requested;
  const activeThemeId = builtInThemeIds.has(migratedActive) || customThemes.some((theme) => theme.id === migratedActive) ? migratedActive : BRAND_THEME_ID;

  return {
    schemaVersion: THEME_STORAGE_VERSION,
    activeThemeId,
    customThemes,
    userSelected: Boolean(source.userSelected),
    manualChangeAt: typeof source.manualChangeAt === 'string' ? source.manualChangeAt : '',
  };
}

export function getThemeDisplayName(preference: ThemePreferenceV4): string {
  const custom = preference.customThemes.find((theme) => theme.id === preference.activeThemeId);
  return custom?.name || getTheme(preference.activeThemeId).name || 'WALLET';
}

export function isBuiltInTheme(themeId: string): boolean { return builtInThemeIds.has(themeId); }
