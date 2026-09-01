import fs from 'node:fs';
const read = (p) => fs.readFileSync(p, 'utf8');
const app = read('src/App.jsx');
const screen = read('src/components/ConnectionErrorScreen.jsx');
const store = read('src/stores/serverStore.ts');
const state = read('src/runtime/connectionState.ts');
const client = read('src/api/client.ts');
const connectivity = read('src/services/connectivityService.ts');
const shell = read('src/components/AppShell.jsx');
const send = read('src/views/SendRequestView.jsx');
const autopay = read('src/components/AutoPaySettings.jsx');
const ai = read('src/components/WalletAIChat.jsx');
const checks = [
  ['Customer connection copy exists', (screen.includes("Can&apos;t connect to WALLET servers") || screen.includes("Can't connect to WALLET servers")) && screen.includes('Check your internet')],
  ['Reload action retries real bootstrap', screen.includes('onClick={() => void retry()}') && store.includes('await deps.connectivity.check()')],
  ['Connectivity probe has a stable exported contract', client.includes('export async function probeWalletServer') && connectivity.includes("import { probeWalletServer } from '@/api/client'") && !connectivity.includes('client.probe(')],
  ['Reload is single-flight', state.includes('class BootstrapCoordinator') && store.includes('get().retrying')],
  ['Retry keeps connection surface mounted', store.includes("keepConnectionSurface = get().initialized && get().startupState === 'connection_error'")],
  ['Skip is development-only in UI', screen.includes('import.meta.env.DEV && <button className="connection-skip-button"')],
  ['Skip is development-only in state layer', store.includes('if (!deps.developmentMode) return')],
  ['Preview is a runtime mode, not fake auth', state.includes("runtimeMode: 'ui_preview'") && state.includes("authState: 'checking'")],
  ['Preview bypasses WALLET server gate', state.includes("return runtimeMode === 'online'") && store.includes('if (!shouldRunWalletServerGate(get().runtimeMode)) return')],
  ['App gives Preview routing priority', app.includes('const walletUi = canRenderWalletUi(gate)') && app.indexOf('walletUi ? <AuthenticatedRoutes') < app.indexOf("startupState === 'connection_error'")],
  ['Preview banner and Exit Preview exist', shell.includes('UI PREVIEW') && shell.includes('Server not connected') && shell.includes('exitPreview')],
  ['Server API requests are blocked in Preview', client.includes('isUiPreviewActive()') && client.includes('Server requests are disabled in UI Preview mode')],
  ['Send money is UI-blocked in Preview', send.includes('financialBlocked = demoMode || previewMode') && send.includes("Payments aren't available in UI Preview")],
  ['AutoPay mutations are UI-blocked in Preview', autopay.includes('financialBlocked = demoMode || previewMode') && autopay.includes('AutoPay changes')],
  ['Wallet AI refuses private balance without servers', ai.includes("I can't retrieve your current balance while WALLET servers are unavailable")],
  ['Public market networking stays independent', read('src/lib/marketClient.js').includes('networkBridge.fetchJson') && !read('src/lib/marketClient.js').includes('apiClient')],
  ['Connection screen does not expose raw technical errors', !screen.match(/ECONNREFUSED|HTTP 500|localhost|Authorization|Bearer|stack/i)],
];
let failed = 0;
for (const [name, pass] of checks) { console.log(`${pass ? '[PASS]' : '[FAIL]'} ${name}`); if (!pass) failed += 1; }
console.log(`Connection/Preview audit: ${checks.length - failed}/${checks.length} passed.`);
process.exitCode = failed ? 1 : 0;
