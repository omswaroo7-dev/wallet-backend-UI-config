export const BRAND_THEME_ID = '00-obsidian-gold';

const withInteractionTokens = (theme) => ({
  ...theme,
  gui: theme.gui || theme.accent,
  box: theme.box || theme.card,
  border: theme.border || theme.muted,
  glow: theme.glow || theme.accent,
  selection: theme.selection || theme.accent,
  selectionText: theme.selectionText || theme.text,
});

export const themes = [
  withInteractionTokens({
    id: BRAND_THEME_ID,
    name: 'Obsidian Gold',
    bg: '#050505',
    card: '#151515',
    accent: '#E9A42B',
    hover: '#FDEB9E',
    success: '#3BD88F',
    danger: '#F15B64',
    text: '#FFFFFF',
    muted: '#BEB6A8',
    deepAccent: '#B37106',
    gui: '#D8B463',
    box: '#171715',
    border: '#6C572E',
    glow: '#E9A42B',
    selection: '#75633A',
    selectionText: '#FFFFFF',
  }),
  withInteractionTokens({
    id: '01-midnight', name: 'Midnight Executive', bg: '#0A1128', card: '#1E293B', accent: '#2563EB', hover: '#60A5FA', success: '#10B981', danger: '#EF4444', text: '#F8FAFC', muted: '#94A3B8',
    gui: '#5B8CFF', box: '#18263B', border: '#3E587C', glow: '#2563EB', selection: '#355A91', selectionText: '#FFFFFF',
  }),
  withInteractionTokens({
    id: '02-bella-duffy', name: 'Bella Duffy Custom', bg: '#F5F3FF', card: '#FFFFFF', accent: '#7C3AED', hover: '#D946EF', success: '#10B981', danger: '#EF4444', text: '#1E1B4B', muted: '#6B7280',
    gui: '#8B5CF6', box: '#FFFFFF', border: '#C4B5FD', glow: '#A855F7', selection: '#DDD6FE', selectionText: '#2E1065',
  }),
  withInteractionTokens({
    id: '03-cyberpunk', name: 'Cyberpunk Obsidian', bg: '#000000', card: '#111827', accent: '#00FFFF', hover: '#EC4899', success: '#22C55E', danger: '#EF4444', text: '#FFFFFF', muted: '#94A3B8',
    gui: '#00E5E5', box: '#0D1626', border: '#155E75', glow: '#00FFFF', selection: '#0E7490', selectionText: '#ECFEFF',
  }),
  withInteractionTokens({
    id: '04-emerald-vault', name: 'Emerald Vault', bg: '#052E16', card: '#065F46', accent: '#D4AF37', hover: '#6EE7B7', success: '#10B981', danger: '#EF4444', text: '#F8FAFC', muted: '#9CA3AF',
    gui: '#D9BC63', box: '#07513F', border: '#3F7B67', glow: '#D4AF37', selection: '#5F7048', selectionText: '#FFFFFF',
  }),
  withInteractionTokens({
    id: '05-minimal-frost', name: 'Minimal Frost Light', bg: '#F9FAFB', card: '#FFFFFF', accent: '#3B82F6', hover: '#4F46E5', success: '#10B981', danger: '#EF4444', text: '#1E293B', muted: '#64748B',
    gui: '#3B82F6', box: '#FFFFFF', border: '#CBD5E1', glow: '#60A5FA', selection: '#BFDBFE', selectionText: '#172554',
  }),
  withInteractionTokens({
    id: '06-crimson-noir', name: 'Crimson Noir', bg: '#1A1A1A', card: '#2D2D2D', accent: '#DC2626', hover: '#F87171', success: '#10B981', danger: '#B91C1C', text: '#FFFFFF', muted: '#A1A1AA',
    gui: '#E05252', box: '#262626', border: '#5D3333', glow: '#DC2626', selection: '#7F3B3B', selectionText: '#FFFFFF',
  }),
  withInteractionTokens({
    id: '07-oceanic-teal', name: 'Oceanic Teal', bg: '#0B2E3B', card: '#0F3A4A', accent: '#06B6D4', hover: '#22D3EE', success: '#34D399', danger: '#EF4444', text: '#F0FDFA', muted: '#94A3B8',
    gui: '#2DD4BF', box: '#103643', border: '#2C6673', glow: '#06B6D4', selection: '#296B75', selectionText: '#F0FDFA',
  }),
  withInteractionTokens({
    id: '08-royal-amethyst', name: 'Royal Amethyst', bg: '#1E1033', card: '#2D1B4E', accent: '#D4AF37', hover: '#FBBF24', success: '#10B981', danger: '#EF4444', text: '#F5F3FF', muted: '#A78BFA',
    gui: '#D8B85C', box: '#291747', border: '#644B7E', glow: '#D4AF37', selection: '#695A55', selectionText: '#FFFFFF',
  }),
  withInteractionTokens({
    id: '09-neon-lime', name: 'Neon Lime', bg: '#0F172A', card: '#1E293B', accent: '#84CC16', hover: '#A3E635', success: '#22C55E', danger: '#EF4444', text: '#F8FAFC', muted: '#64748B',
    gui: '#93D82C', box: '#1B2638', border: '#536A3F', glow: '#84CC16', selection: '#4D6B2E', selectionText: '#F7FEE7',
  }),
  withInteractionTokens({
    id: '10-arctic-frost', name: 'Arctic Frost', bg: '#F1F5F9', card: '#FFFFFF', accent: '#0EA5E9', hover: '#38BDF8', success: '#10B981', danger: '#EF4444', text: '#0F172A', muted: '#64748B',
    gui: '#0EA5E9', box: '#FFFFFF', border: '#BAE6FD', glow: '#38BDF8', selection: '#BAE6FD', selectionText: '#082F49',
  }),
  withInteractionTokens({
    id: '11-warm-sandstone', name: 'Warm Sandstone', bg: '#FAF6F0', card: '#FFFFFF', accent: '#D97742', hover: '#F59E0B', success: '#4ADE80', danger: '#EF4444', text: '#292524', muted: '#78716C',
    gui: '#D98255', box: '#FFFDFC', border: '#E7CDB8', glow: '#D97742', selection: '#F1D3BE', selectionText: '#3F1D0B',
  }),
  withInteractionTokens({
    id: '12-graphite-mono', name: 'Graphite Mono', bg: '#111111', card: '#1F1F1F', accent: '#F97316', hover: '#FB923C', success: '#22C55E', danger: '#EF4444', text: '#FFFFFF', muted: '#9CA3AF',
    gui: '#F28A3A', box: '#1C1C1C', border: '#55504C', glow: '#F97316', selection: '#6F5748', selectionText: '#FFFFFF',
  }),
  withInteractionTokens({
    id: '13-sakura-bloom', name: 'Sakura Bloom', bg: '#FDF2F8', card: '#FFFFFF', accent: '#DB2777', hover: '#F472B6', success: '#10B981', danger: '#EF4444', text: '#500724', muted: '#9D174D',
    gui: '#DB2777', box: '#FFFFFF', border: '#F9A8D4', glow: '#F472B6', selection: '#FBCFE8', selectionText: '#500724',
  }),
  withInteractionTokens({
    id: '14-vintage-brass', name: 'Vintage Brass', bg: '#2B1E16', card: '#3E2E23', accent: '#B08D57', hover: '#D4AF37', success: '#4ADE80', danger: '#B91C1C', text: '#FDF6E3', muted: '#A89880',
    gui: '#C09A61', box: '#392A20', border: '#6C5841', glow: '#B08D57', selection: '#6F5C44', selectionText: '#FFF8E7',
  }),
  withInteractionTokens({
    id: '15-aurora-night', name: 'Aurora Night', bg: '#0B0F19', card: '#1A1F2E', accent: '#34D399', hover: '#A78BFA', success: '#22C55E', danger: '#EF4444', text: '#F0FDF4', muted: '#94A3B8',
    gui: '#45D8A5', box: '#171C29', border: '#40506A', glow: '#34D399', selection: '#366A60', selectionText: '#F0FDF4',
  }),
];

export const getTheme = (id) => themes.find((theme) => theme.id === id) || themes[0];
