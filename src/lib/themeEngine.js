import { BRAND_THEME_ID, getTheme } from '@/data/themes.js';
import { normalizeThemePreference } from '@/themes/themeModel';

export const isLightColor = (hex) => {
  const clean = String(hex || '').replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255; const g = parseInt(clean.slice(2, 4), 16) / 255; const b = parseInt(clean.slice(4, 6), 16) / 255;
  const linear = (component) => component <= 0.03928 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4;
  return (0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)) > 0.48;
};

function builtInResolved(id) {
  const theme = getTheme(id || BRAND_THEME_ID);
  return { id: theme.id, name: theme.name, bg: theme.bg, bgSecondary: theme.card, card: theme.box || theme.card, box: theme.box || theme.card, accent: theme.gui || theme.accent, gui: theme.gui || theme.accent, hover: theme.hover, deepAccent: theme.deepAccent || theme.accent, border: theme.border || theme.muted, selection: theme.selection || theme.accent, selectionText: theme.selectionText || theme.text, success: theme.success, warning: '#F59E0B', danger: theme.danger, text: theme.text, muted: theme.muted };
}

export function resolveThemeTokens(themeState = {}) {
  const preference = normalizeThemePreference(themeState);
  const custom = preference.customThemes.find((theme) => theme.id === preference.activeThemeId);
  if (!custom) return builtInResolved(preference.activeThemeId);
  const t = custom.tokens;
  return { id: custom.id, name: custom.name, bg: t.background, bgSecondary: t.backgroundSecondary, card: t.surface, box: t.surface, accent: t.accent, gui: t.accent, hover: t.buttonHover, deepAccent: t.accent, border: t.border, selection: t.selection, selectionText: t.selectionText, success: t.success, warning: t.warning, danger: t.danger, text: t.text, muted: t.textSecondary };
}

export function applyThemeTokens(themeState = {}) {
  const selected = resolveThemeTokens(themeState); const root = document.documentElement; const tone = isLightColor(selected.bg) ? 'light' : 'dark';
  root.dataset.theme = selected.id; root.dataset.tone = tone; root.dataset.themeSelection = 'manual'; root.style.colorScheme = tone;
  root.style.setProperty('--bg-primary', selected.bg); root.style.setProperty('--bg-secondary', selected.bgSecondary || selected.bg); root.style.setProperty('--card-bg', selected.box || selected.card); root.style.setProperty('--box-surface', selected.box || selected.card); root.style.setProperty('--accent-primary', selected.gui || selected.accent); root.style.setProperty('--gui-accent', selected.gui || selected.accent); root.style.setProperty('--accent-hover', selected.hover); root.style.setProperty('--accent-deep', selected.deepAccent || selected.accent); root.style.setProperty('--accent-contrast', isLightColor(selected.gui || selected.accent) ? '#111827' : '#FFFFFF'); root.style.setProperty('--theme-border', selected.border || selected.muted); root.style.setProperty('--theme-glow', selected.accent); root.style.setProperty('--selection-bg', selected.selection || selected.accent); root.style.setProperty('--selection-text', selected.selectionText || selected.text); root.style.setProperty('--success', selected.success); root.style.setProperty('--warning', selected.warning); root.style.setProperty('--danger', selected.danger); root.style.setProperty('--text-primary', selected.text); root.style.setProperty('--text-muted', selected.muted);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', selected.bg); return selected;
}
