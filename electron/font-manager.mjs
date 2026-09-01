import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MAX_FONT_BYTES = 24 * 1024 * 1024;
const EXTENSIONS = new Set(['.woff2', '.woff', '.ttf', '.otf']);
const WEB_FONTS = Object.freeze({
  inter: { label: 'Inter', query: 'Inter:wght@400..700' },
  roboto: { label: 'Roboto', query: 'Roboto:wght@400..700' },
  lato: { label: 'Lato', query: 'Lato:wght@400..700' },
  'source-sans-3': { label: 'Source Sans 3', query: 'Source+Sans+3:wght@400..700' },
  'ibm-plex-sans': { label: 'IBM Plex Sans', query: 'IBM+Plex+Sans:wght@400..700' },
});
const cleanLabel = (value, fallback = 'Local font') => String(value || '').trim().replace(/[\u0000-\u001F]/g, '').replace(/\s+/g, ' ').slice(0, 80) || fallback;
const signatureKind = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return '';
  const ascii = buffer.subarray(0, 4).toString('ascii');
  if (ascii === 'wOF2') return 'woff2';
  if (ascii === 'wOFF') return 'woff';
  if (ascii === 'OTTO') return 'otf';
  if (buffer[0] === 0x00 && buffer[1] === 0x01 && buffer[2] === 0x00 && buffer[3] === 0x00) return 'ttf';
  if (ascii === 'true') return 'ttf';
  return '';
};
export function validateFontBuffer(buffer, extension = '') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 64 || buffer.length > MAX_FONT_BYTES) throw new Error('Font file size is invalid.');
  const ext = String(extension || '').toLowerCase();
  if (!EXTENSIONS.has(ext)) throw new Error('Unsupported font format. WALLET accepts WOFF2, WOFF, TTF, or OTF.');
  const kind = signatureKind(buffer);
  if (!kind || `.${kind}` !== ext) throw new Error('Font signature does not match the selected file format.');
  return { kind, size: buffer.length };
}
function atomicJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(temp, file);
}
async function safeFetch(url, allowedHosts, options = {}) {
  let target = new URL(url);
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    if (target.protocol !== 'https:' || !allowedHosts.has(target.hostname)) throw new Error('Font provider destination is not permitted.');
    const response = await fetch(target, { ...options, redirect: 'manual', signal: AbortSignal.timeout(12_000) });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Font provider returned an invalid redirect.');
      target = new URL(location, target); continue;
    }
    return response;
  }
  throw new Error('Font provider redirected too many times.');
}
export function createFontManager({ app, dialog }) {
  const dir = path.join(app.getPath('userData'), 'fonts');
  const indexFile = path.join(dir, 'index.json');
  const loadIndex = () => { try { const parsed = JSON.parse(fs.readFileSync(indexFile, 'utf8')); return Array.isArray(parsed?.fonts) ? parsed.fonts : []; } catch { return []; } };
  const saveIndex = (fonts) => atomicJson(indexFile, { schemaVersion: 1, fonts });
  const safeEntry = (entry) => ({ id: entry.id, label: entry.label, family: entry.family, source: entry.source, format: entry.format, size: entry.size, createdAt: entry.createdAt });
  const resolveEntry = (id) => loadIndex().find((entry) => entry.id === id);
  const persistBuffer = (buffer, { label, source, extension }) => {
    const { kind, size } = validateFontBuffer(buffer, extension);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const digest = crypto.createHash('sha256').update(buffer).digest('hex');
    const id = `font_${digest.slice(0, 24)}`; const filename = `${id}.${kind}`; const destination = path.join(dir, filename);
    if (!fs.existsSync(destination)) fs.writeFileSync(destination, buffer, { mode: 0o600 });
    const fonts = loadIndex(); const previous = fonts.find((entry) => entry.id === id);
    const entry = { id, filename, label: cleanLabel(label, previous?.label || 'Local font'), family: `WALLET Local ${digest.slice(0, 12)}`, source, format: kind, size, createdAt: previous?.createdAt || new Date().toISOString() };
    saveIndex([...fonts.filter((item) => item.id !== id), entry]); return safeEntry(entry);
  };
  return {
    list() { return loadIndex().map(safeEntry); },
    async importFile() {
      const selection = await dialog.showOpenDialog({ title: 'Import font file', properties: ['openFile'], filters: [{ name: 'Supported fonts', extensions: ['woff2', 'woff', 'ttf', 'otf'] }] });
      if (selection.canceled || selection.filePaths.length !== 1) return { cancelled: true };
      const file = selection.filePaths[0]; const extension = path.extname(file).toLowerCase(); const stat = fs.statSync(file);
      if (!stat.isFile() || stat.size > MAX_FONT_BYTES) throw new Error('Font file is too large or invalid.');
      return { cancelled: false, font: persistBuffer(fs.readFileSync(file), { label: path.basename(file, extension), source: 'imported', extension }) };
    },
    async downloadWebFont(fontKey) {
      const definition = WEB_FONTS[String(fontKey || '')]; if (!definition) throw new Error('Unknown WALLET web-font catalog entry.');
      const cssUrl = `https://fonts.googleapis.com/css2?family=${definition.query}&display=swap`;
      const cssResponse = await safeFetch(cssUrl, new Set(['fonts.googleapis.com']), { headers: { Accept: 'text/css', 'User-Agent': 'Mozilla/5.0 AppleWebKit/537.36 Chrome/131 Safari/537.36' } });
      if (!cssResponse.ok) throw new Error(`Font metadata provider returned ${cssResponse.status}.`);
      const css = await cssResponse.text(); if (css.length > 256_000) throw new Error('Font metadata response is too large.');
      const urls = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/g)].map((match) => match[1]); const fontUrl = urls.at(-1);
      if (!fontUrl) throw new Error('Font provider did not return a supported WOFF2 binary.');
      const fontResponse = await safeFetch(fontUrl, new Set(['fonts.gstatic.com']), { headers: { Accept: 'font/woff2,*/*;q=0.1' } });
      if (!fontResponse.ok) throw new Error(`Font binary provider returned ${fontResponse.status}.`);
      const mime = String(fontResponse.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!['font/woff2', 'application/font-woff', 'application/octet-stream'].includes(mime)) throw new Error('Font provider returned an unexpected content type.');
      return persistBuffer(Buffer.from(await fontResponse.arrayBuffer()), { label: definition.label, source: 'downloaded', extension: '.woff2' });
    },
    getData(id) {
      const entry = resolveEntry(id); if (!entry) throw new Error('Local font is unavailable.');
      const file = path.join(dir, path.basename(entry.filename)); const buffer = fs.readFileSync(file); validateFontBuffer(buffer, `.${entry.format}`);
      const mime = entry.format === 'woff2' ? 'font/woff2' : entry.format === 'woff' ? 'font/woff' : entry.format === 'otf' ? 'font/otf' : 'font/ttf';
      return { ...safeEntry(entry), dataUrl: `data:${mime};base64,${buffer.toString('base64')}` };
    },
    rename(id, label) {
      const fonts = loadIndex(); let updated = null;
      const next = fonts.map((entry) => entry.id === id ? (updated = { ...entry, label: cleanLabel(label, entry.label) }) : entry);
      if (!updated) throw new Error('Local font is unavailable.'); saveIndex(next); return safeEntry(updated);
    },
    remove(id) {
      const fonts = loadIndex(); const entry = fonts.find((item) => item.id === id); if (!entry) return { removed: false };
      const file = path.join(dir, path.basename(entry.filename)); try { fs.unlinkSync(file); } catch (error) { if (error?.code !== 'ENOENT') throw error; }
      saveIndex(fonts.filter((item) => item.id !== id)); return { removed: true };
    },
  };
}
