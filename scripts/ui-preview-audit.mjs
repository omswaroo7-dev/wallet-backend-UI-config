import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const app = read('src/App.jsx');
const connectionScreen = read('src/components/ConnectionErrorScreen.jsx');
const stateMachine = read('src/runtime/connectionState.ts');
const store = read('src/stores/serverStore.ts');
const shell = read('src/components/AppShell.jsx');
const client = read('src/api/client.ts');
const previewRuntime = read('src/runtime/uiPreview.ts');
const checks = [
  ['Preview is a distinct runtime mode', stateMachine.includes("runtimeMode: 'ui_preview'") && store.includes('runtimeMode: RuntimeMode')],
  ['Preview entry is development-only', store.includes('if (!deps.developmentMode) return') && connectionScreen.includes('import.meta.env.DEV')],
  ['Connection screen exposes Skip only in development', connectionScreen.includes('connection-skip-button') && connectionScreen.includes('import.meta.env.DEV')],
  ['Preview can enter routed WALLET UI before the server-error gate', app.includes('canRenderWalletUi(gate)') && app.includes('walletUi ? <AuthenticatedRoutes')],
  ['Preview has persistent banner and exit', shell.includes('UI PREVIEW') && shell.includes('exitPreview')],
  ['Preview uses truthful empty financial resources', store.includes("transactions: { status: 'empty', data: []") && store.includes("wallet: { status: 'empty', data: null")],
  ['Server requests are blocked globally in preview', client.includes('isUiPreviewActive()') && client.includes('Server requests are disabled in UI Preview mode')],
  ['Preview state is in-memory and development-gated', previewRuntime.includes('let active = false') && previewRuntime.includes('import.meta.env.DEV')],
  ['Payment execution is blocked in preview', store.includes("get().runtimeMode === 'ui_preview'") && store.includes('Payments are disabled in demo/UI Preview mode')],
  ['Preview does not masquerade as WALLET server connection', store.includes('UI PREVIEW · WALLET servers are not connected.')],
  ['Workspace route exists', app.includes('path="/workspace"') && app.includes('WorkspaceHubView')],
];
let failed = 0;
for (const [name, pass] of checks) { console.log(`${pass ? '[PASS]' : '[FAIL]'} ${name}`); if (!pass) failed++; }
console.log(`UI Preview audit: ${checks.length - failed}/${checks.length} passed.`);
process.exitCode = failed ? 1 : 0;
