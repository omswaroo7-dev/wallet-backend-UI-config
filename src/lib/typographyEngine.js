export const TYPOGRAPHY_DEFAULT = Object.freeze({
  fontId: 'wallet-default',
  label: 'WALLET Default',
  family: 'Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  source: 'builtin',
  scale: 1,
  weight: 400,
});

export const BUILTIN_FONTS = Object.freeze([
  TYPOGRAPHY_DEFAULT,
  { fontId: 'system-ui', label: 'System UI', family: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', source: 'builtin' },
  { fontId: 'segoe-ui', label: 'Segoe UI', family: '"Segoe UI", Tahoma, Geneva, Verdana, sans-serif', source: 'builtin' },
  { fontId: 'arial', label: 'Arial', family: 'Arial, Helvetica, sans-serif', source: 'builtin' },
  { fontId: 'helvetica', label: 'Helvetica-compatible', family: 'Helvetica, Arial, sans-serif', source: 'builtin' },
  { fontId: 'georgia', label: 'Georgia', family: 'Georgia, "Times New Roman", serif', source: 'builtin' },
  { fontId: 'times-new-roman', label: 'Times New Roman', family: '"Times New Roman", Times, serif', source: 'builtin' },
  { fontId: 'verdana', label: 'Verdana', family: 'Verdana, Geneva, sans-serif', source: 'builtin' },
  { fontId: 'tahoma', label: 'Tahoma', family: 'Tahoma, Verdana, sans-serif', source: 'builtin' },
  { fontId: 'trebuchet-ms', label: 'Trebuchet MS', family: '"Trebuchet MS", Arial, sans-serif', source: 'builtin' },
  { fontId: 'courier-new', label: 'Courier New / Mono', family: '"Courier New", Courier, monospace', source: 'builtin' },
]);

export const WEB_FONT_CATALOG = Object.freeze([
  { id: 'inter', label: 'Inter', family: 'Inter' },
  { id: 'roboto', label: 'Roboto', family: 'Roboto' },
  { id: 'lato', label: 'Lato', family: 'Lato' },
  { id: 'source-sans-3', label: 'Source Sans 3', family: 'Source Sans 3' },
  { id: 'ibm-plex-sans', label: 'IBM Plex Sans', family: 'IBM Plex Sans' },
]);

const clamp = (value, min, max) => Math.min(max, Math.max(min, Number(value)));
/** @param {unknown} value */
export function normalizeTypographyPreference(value = {}) {
  const raw = value && typeof value === 'object' ? value : {};
  const source = ['builtin', 'imported', 'downloaded'].includes(raw.source) ? raw.source : TYPOGRAPHY_DEFAULT.source;
  const fontId = typeof raw.fontId === 'string' && /^[A-Za-z0-9._:-]{1,160}$/.test(raw.fontId) ? raw.fontId : TYPOGRAPHY_DEFAULT.fontId;
  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 80) : TYPOGRAPHY_DEFAULT.label;
  const family = typeof raw.family === 'string' && raw.family.trim() && raw.family.length <= 240 ? raw.family.trim() : TYPOGRAPHY_DEFAULT.family;
  const weight = [400, 500, 600, 700].includes(Number(raw.weight)) ? Number(raw.weight) : 400;
  return { fontId, label, family, source, scale: clamp(raw.scale || 1, 0.85, 1.25), weight };
}

export function applyTypographyTokens(preference) {
  const safe = normalizeTypographyPreference(preference);
  const root = document.documentElement;
  root.style.setProperty('--wallet-font-family', safe.family);
  root.style.setProperty('--wallet-font-scale', String(safe.scale));
  root.style.setProperty('--wallet-font-weight', String(safe.weight));
  root.dataset.walletFontId = safe.fontId;
  return safe;
}
