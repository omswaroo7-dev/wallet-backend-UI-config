const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld('walletDesktop', Object.freeze({
  platform: 'electron',
  runtime: Object.freeze({
    rendererReady: (details) => invoke('wallet:renderer-ready', {
      details: details && typeof details === 'object' ? details : {},
    }),
  }),
  guardian: Object.freeze({
    health: () => invoke('wallet:guardian', { operation: 'health' }),
    ingest: (transactions, allowResearch) => invoke('wallet:guardian', { operation: 'ingest', transactions, allowResearch }),
    monitor: (walletId) => invoke('wallet:guardian', { operation: 'monitor', walletId }),
    timeline: (walletId, limit) => invoke('wallet:guardian', { operation: 'timeline', walletId, limit }),
    moneyMap: (walletId) => invoke('wallet:guardian', { operation: 'moneyMap', walletId }),
    clearLocalIntelligence: (walletId) => invoke('wallet:guardian', { operation: 'clearLocalIntelligence', walletId }),
    transaction: (walletId, transactionId) => invoke('wallet:guardian', { operation: 'transaction', walletId, transactionId }),
    query: (walletId, prompt) => invoke('wallet:guardian', { operation: 'query', walletId, prompt }),
  }),
  fonts: Object.freeze({
    list: () => invoke('wallet:fonts', { operation: 'list' }),
    importFile: () => invoke('wallet:fonts', { operation: 'import' }),
    download: (fontKey) => invoke('wallet:fonts', { operation: 'download', fontKey }),
    get: (id) => invoke('wallet:fonts', { operation: 'get', id }),
    rename: (id, label) => invoke('wallet:fonts', { operation: 'rename', id, label }),
    remove: (id) => invoke('wallet:fonts', { operation: 'remove', id }),
  }),
  archive: Object.freeze({
    saveHtml: (defaultName, html) => invoke('wallet:archive-save', { defaultName, html }),
  }),
  autopay: Object.freeze({
    configure: (backendUrl) => invoke('wallet:autopay', { operation: 'configure', backendUrl }),
    settings: () => invoke('wallet:autopay', { operation: 'settings:get' }),
    updateSettings: (patch) => invoke('wallet:autopay', { operation: 'settings:update', patch }),
    list: (walletId) => invoke('wallet:autopay', { operation: 'list', walletId }),
    get: (walletId, ruleId) => invoke('wallet:autopay', { operation: 'get', walletId, ruleId }),
    create: (rule, executionCredential) => invoke('wallet:autopay', { operation: 'create', rule, executionCredential }),
    update: (walletId, ruleId, patch, activate = false, executionCredential) => invoke('wallet:autopay', { operation: 'update', walletId, ruleId, patch, activate, executionCredential }),
    pause: (walletId, ruleId) => invoke('wallet:autopay', { operation: 'pause', walletId, ruleId }),
    resume: (walletId, ruleId) => invoke('wallet:autopay', { operation: 'resume', walletId, ruleId }),
    remove: (walletId, ruleId) => invoke('wallet:autopay', { operation: 'delete', walletId, ruleId }),
    skipOccurrence: (walletId, ruleId) => invoke('wallet:autopay', { operation: 'skip-occurrence', walletId, ruleId }),
    evaluate: () => invoke('wallet:autopay', { operation: 'evaluate' }),
    notifications: (walletId) => invoke('wallet:autopay', { operation: 'notifications', walletId }),
    recordManualResult: (walletId, ruleId, result) => invoke('wallet:autopay', { operation: 'record-manual-result', walletId, ruleId, result }),
  }),
  gguf: Object.freeze({
    status: () => invoke('wallet:gguf', { operation: 'status' }),
    verify: () => invoke('wallet:gguf', { operation: 'verify' }),
    replace: () => invoke('wallet:gguf', { operation: 'replace' }),
  }),
  ai: Object.freeze({
    status: () => invoke('wallet:ai', { operation: 'status' }),
    prompt: (prompt) => invoke('wallet:ai', { operation: 'prompt', prompt }),
    stop: () => invoke('wallet:ai', { operation: 'stop' }),
  }),
}));
