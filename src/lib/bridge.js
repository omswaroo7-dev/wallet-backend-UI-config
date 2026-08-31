const THEME_STORAGE_KEY = 'wallet-ui-theme-preference-v3';

const safeParse = (raw) => {
  try { return raw ? JSON.parse(raw) : null; }
  catch { return null; }
};

export const themeBridge = {
  loadSync() {
    return safeParse(window.localStorage.getItem(THEME_STORAGE_KEY)) || {};
  },
  async load() {
    return this.loadSync();
  },
  async save(theme) {
    window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
    return theme;
  },
};

export const networkBridge = {
  async fetchJson(url) {
    const target = new URL(String(url));
    const allowed = new Set([
      'api.frankfurter.dev',
      'open.er-api.com',
      'query1.finance.yahoo.com',
      'api.worldbank.org',
    ]);
    if (target.protocol !== 'https:' || !allowed.has(target.hostname)) throw new Error('Public data destination is not permitted.');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(target, { signal: controller.signal, cache: 'no-store', headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`Public reference service returned ${response.status}.`);
      return await response.json();
    } finally {
      window.clearTimeout(timer);
    }
  },
};
