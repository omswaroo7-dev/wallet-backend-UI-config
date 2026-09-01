import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));
const checks = [];
const check = (name, condition) => checks.push({ name, pass: Boolean(condition) });

const pkg = JSON.parse(read('package.json'));
const serverStore = read('src/stores/serverStore.ts');
const uiStore = read('src/stores/uiStore.ts');
const sendView = read('src/views/SendRequestView.jsx');
const loginView = read('src/views/LoginView.jsx');
const sessionStore = read('src/security/sessionStore.ts');
const runtime = read('src/config/runtime.ts');
const apiClient = read('src/api/client.ts');
const types = read('src/api/types.ts');
const docs = read('docs/BACKEND_INTEGRATION_CONTRACT.md');
const demoDocs = read('docs/DEMO_VS_PRODUCTION.md');
const guardianServer = read('guardian/src/server.ts');
const guardianSecurity = read('guardian/src/security.ts');
const guardianResearch = read('guardian/src/research.ts');
const guardianDatabase = read('guardian/src/database.ts');
const guardianStore = read('src/stores/guardianStore.ts');
const guardianRuntime = read('src/config/guardianRuntime.ts');
const controlTypes = read('src/api/control.types.ts');
const controlApi = read('src/api/control.api.ts');
const themeModel = read('src/themes/themeModel.ts');
const themeManager = read('src/components/ThemeManager.jsx');
const walletUiActions = read('src/ai/uiActions.ts');
const walletAiController = read('src/ai/walletUiController.ts');
const walletAiChat = read('src/components/WalletAIChat.jsx');
const secureAuthorizationModal = read('src/components/SecureAuthorizationModal.jsx');
const securityApi = read('src/api/security.api.ts');
const styles = read('src/styles.css');

check('WALLET package declares Electron desktop runtime', Boolean(pkg.devDependencies?.electron) && Boolean(pkg.devDependencies?.['electron-builder']) && pkg.main === 'electron/main.mjs');
check('WALLET package exposes Electron development and Windows build scripts', /electron/.test(String(pkg.scripts?.['electron:dev'])) && (/electron-builder/.test(String(pkg.scripts?.['electron:build'])) || /release:windows/.test(String(pkg.scripts?.['electron:build'])) && /release-windows/.test(String(pkg.scripts?.['release:windows']))));
check('Legacy authoritative appStore removed', !exists('src/stores/appStore.js') && !exists('src/stores/appStore.ts'));
check('No remote money-authority backend is bundled', !exists('server') && !exists('backend'));
const electronMain = read('electron/main.mjs');
const electronPreload = read('electron/preload.cjs');
const mainEntry = read('src/main.js');
const ggufRuntime = read('runtime/gguf-manager.mjs');
const cameraModal = read('src/components/CameraCaptureModal.jsx');
const archiveModule = read('src/archive/monthlyArchive.ts');
const archivePrompt = read('src/components/MonthlyArchivePrompt.jsx');
const spendingModule = read('src/features/spending/categorySpending.ts');
const aiSpendingView = read('src/views/AISpendingView.jsx');
check('Electron renderer isolation is hardened', /contextIsolation:\s*true/.test(electronMain) && /nodeIntegration:\s*false/.test(electronMain) && /sandbox:\s*true/.test(electronMain));
check('Electron dev readiness accepts verified React mount through IPC or DOM probe', /wallet:renderer-ready/.test(electronMain) && /rendererReady/.test(electronPreload) && /startRendererDomProbe/.test(electronMain) && /walletRendererMounted/.test(mainEntry) && /walletReady:\s*true/.test(electronMain));
const preloadRequires = electronPreload.match(/\brequire\s*\([^)]*\)/g) || [];
check('Electron preload is sandbox-compatible CommonJS with narrow allowlisted capabilities', /require\(['"]electron['"]\)/.test(electronPreload) && preloadRequires.every((call) => /require\(['"]electron['"]\)/.test(call)) && /contextBridge\.exposeInMainWorld/.test(electronPreload) && /guardian:/.test(electronPreload) && /archive:/.test(electronPreload) && /gguf:/.test(electronPreload) && /rendererReady/.test(electronPreload) && !/(child_process|execute-anything|\bfs\.|shell\.)/.test(electronPreload));
check('Electron package runs as normal Windows user', pkg.build?.win?.requestedExecutionLevel === 'asInvoker' && pkg.build?.nsis?.perMachine === false);
check('Electron Guardian child uses bundled Electron Node runtime', /ELECTRON_RUN_AS_NODE/.test(electronMain) && /process\.execPath/.test(electronMain) && !/system node|node\.exe/i.test(electronMain));
check('GGUF runtime is external, validated and atomically replaceable', exists('Wallet GGUF/model-manifest.json') && /verifyInstalledModel/.test(ggufRuntime) && /sha256File/.test(ggufRuntime) && /GGUF/.test(ggufRuntime) && /fs\.renameSync/.test(ggufRuntime) && /backup/.test(ggufRuntime));
check('Camera is explicit, video-only and stops all tracks', /getUserMedia/.test(cameraModal) && /audio:\s*false/.test(cameraModal) && /getTracks\(\)/.test(cameraModal) && /track\.stop\(\)/.test(cameraModal));
check('AI spending is monthly, company-grouped and currency-separated', /transactionInPeriod/.test(spendingModule) && /byCurrency/.test(spendingModule) && /percentage/.test(spendingModule) && /AI & Cloud/.test(aiSpendingView));
check('Monthly archive is consent-driven and contains no secret fields', /Create archive/.test(archivePrompt) && /saveHtml/.test(archiveModule) && /PINs, passwords, OTPs/.test(archiveModule + archivePrompt) && !/(accessToken|authorizationToken|guardianRuntime\.token)/.test(archiveModule));
check('Guardian local engine exists', exists('guardian/src/server.ts') && exists('guardian/src/database.ts') && exists('guardian/src/engine.ts'));
check('Guardian binds loopback only', /127\.0\.0\.1/.test(guardianServer) && !/0\.0\.0\.0/.test(guardianServer));
check('Guardian local API requires runtime token', /x-wallet-guardian-token/.test(guardianServer) && /timingSafeEqual/.test(guardianServer));
check('Guardian blocks mixed-wallet transaction batches', /cross_wallet_batch_rejected/.test(guardianServer));
check('Guardian exposes no payment or ledger mutation route', !/['"]\/v1\/(?:payments|ledger|wallets)[^'"]*['"]/.test(guardianServer));
check('Guardian research is HTTPS-only and SSRF guarded', /protocol !== 'https:'/.test(guardianSecurity) && /resolveSafeResearchUrl/.test(guardianResearch) && /isBlockedIp/.test(guardianSecurity) && /lookup: \(_hostname, _options, callback\)/.test(guardianResearch));
check('Guardian research is bounded and never executes remote HTML', /MAX_RESPONSE_BYTES/.test(guardianResearch) && /MAX_REDIRECTS = 3/.test(guardianResearch) && /REQUEST_TIMEOUT_MS/.test(guardianResearch) && /stripUnsafeHtml/.test(guardianResearch));
check('Guardian uses local SQLite merchant cache and research queue', /node:sqlite/.test(guardianDatabase) && /merchant_cache/.test(guardianDatabase) && /research_queue/.test(guardianDatabase));
check('Guardian frontend client refuses non-loopback runtime URLs', /loopback/.test(guardianRuntime) && /Guardian must use a loopback host/.test(guardianRuntime));
check('Guardian intelligence store is separate from money store', !/serverStore/.test(guardianStore));
check('Default auth is not authenticated', /ONLINE_BOOT_STATE/.test(serverStore) && /authState:\s*'checking'/.test(read('src/runtime/connectionState.ts')) && !/authState:\s*'authenticated'\s*,\s*session:\s*null/.test(serverStore));
check('Backend missing path fails closed', /!deps\.backendConfigured/.test(serverStore) && /connectionErrorGate\(\)/.test(serverStore) && /wallet:\s*emptyResource<WalletSummary>/.test(serverStore));
check('Demo fixtures load only behind explicit development demo branch', /if \(deps\.developmentMode && deps\.demoMode\)[\s\S]*import\('@\/dev-fixtures\/wallet\.fixtures'\)/.test(serverStore));
check('Demo mode is development-gated', /import\.meta\.env\.DEV[\s\S]*VITE_WALLET_DEMO_MODE/.test(runtime));
check('Production does not silently show a fake login', !/mockLogin|accept any password|isAuthenticated:\s*true/i.test(loginView + serverStore));
check('Payment result is backend supplied', /await sendPayment\(/.test(sendView) && /result\?\.transaction/.test(sendView) && !/addTransaction|status:\s*['"]completed['"]/i.test(sendView));
check('Payment confirmation requires exact backend quote and trusted verification', /quotePayment/.test(sendView) && /Continue to secure verification/.test(sendView) && /quoteId/.test(sendView) && /authorizeHighRiskAction/.test(sendView));
check('Payment quote schema exposes fee FX recipient total and source', /feeMinor/.test(types) && /recipientReceivesMinor/.test(types) && /totalChargedMinor/.test(types) && /exchangeRate/.test(types) && /conversionSpreadBps/.test(types) && /paymentSourceId/.test(types));
check('Review dispute subscription and source-lock contracts exist', /subscriptionAuthorizationSchema/.test(controlTypes) && /fundsReviewCaseSchema/.test(controlTypes) && /disputeCaseSchema/.test(controlTypes) && /paymentSourceLockSchema/.test(controlTypes) && /v1\/subscriptions/.test(controlApi) && /v1\/reviews/.test(controlApi) && /v1\/disputes/.test(controlApi) && /v1\/payment-source-locks/.test(controlApi));
check('Payment currency is backend wallet capability', /supportedTransferCurrencies/.test(sendView) && /paymentCurrency/.test(sendView) && !/amountMinor, currency, note/.test(sendView));
check('Display currency is explicitly presentation only', /Display preference remains/.test(sendView));
check('Client idempotency key is supported', /Idempotency-Key/.test(apiClient));
check('Money transport uses integer minor units', /amountMinor:\s*z\.number\(\)\.int/.test(types));
check('$10 starter credit uses status DTO, not launch mutation', /starterCreditStatusSchema/.test(types) && !/availableBalanceMinor\s*\+=\s*1000|availableBalanceMinor:\s*1000/.test(serverStore));
check('walletId and credentials are separate in session DTO', /walletId/.test(types) && /accessToken/.test(types));
check('Server identity consistency is enforced', /assertServerIdentityConsistency/.test(serverStore) && exists('src/services/serverStateValidator.ts'));
check('UI store does not import financial server models', !/serverStore|WalletSummary|WalletTransaction/.test(uiStore));
check('Session storage is abstracted', /interface SecureSessionStore/.test(sessionStore));
check('Production session store does not persist to localStorage', !/localStorage/.test(sessionStore));
check('Central API base URL exists', /VITE_WALLET_API_BASE_URL/.test(runtime) && /runtimeConfig\.apiBaseUrl/.test(apiClient));
check('Production transport requires HTTPS', /must use HTTPS\/WSS in production builds/.test(runtime));
check('Realtime adapter exists without fake events', exists('src/realtime/realtimeClient.ts') && /not_configured/.test(read('src/realtime/realtimeClient.ts')));
check('No realtime credential query parameter', !/[?&](?:token|access_token)=/i.test(read('src/realtime/realtimeClient.ts')));
check('Demo badge exists', exists('src/components/states/DemoBadge.tsx') && /DEMO \/ PREVIEW/.test(read('src/components/states/DemoBadge.tsx')));
check('Backend states include offline/error/loading/empty', ['loading','empty','error','offline'].every((value) => read('src/components/states/BackendStatePanel.tsx').includes(value)));
check('Required backend integration docs exist', exists('docs/BACKEND_INTEGRATION_CONTRACT.md') && exists('docs/DEMO_VS_PRODUCTION.md'));
for (let i = 1; i <= 10; i += 1) check(`Invariant ${i} documented`, new RegExp(`^${i}\\.`, 'm').test(docs));
check('Demo no-fallback rule documented', /No fallback rule/.test(demoDocs));
check('.env example contains public URLs only', /VITE_WALLET_API_BASE_URL=/.test(read('.env.example')) && /VITE_WALLET_REALTIME_URL=/.test(read('.env.example')) && !/(PASSWORD|PRIVATE_KEY|JWT_SECRET|DATABASE_URL|GMAIL|OTP_SECRET|API_SECRET)=/i.test(read('.env.example')));
check('Saved theme model contains all required typed UI color tokens', ['background','backgroundSecondary','surface','text','textSecondary','accent','border','selection','selectionText','buttonHover','success','warning','danger'].every((token) => themeModel.includes(`${token}: string`)) && /schemaVersion:\s*4/.test(themeModel));
check('Saved custom theme lifecycle persists through controlled store actions', ['createTheme','updateTheme','renameTheme','duplicateTheme','deleteTheme','resetCustomTheme','moveCustomTheme','activateTheme','listThemes'].every((action) => uiStore.includes(`${action}(`)) && /persistTheme\(next\)/.test(uiStore) && /themeBridge\.save/.test(uiStore));
check('Built-in themes remain protected while custom presets are editable', /Built-in · protected preset/.test(themeManager) && /Protected presets cannot be edited or deleted/.test(themeManager) && /isBuiltInTheme/.test(uiStore));
check('Wallet AI actions are structured and runtime-whitelisted', /export type WalletUiAction/.test(walletUiActions) && /assertWalletUiAction/.test(walletUiActions) && /UI action is not whitelisted/.test(walletUiActions) && !/(eval\s*\(|new Function\s*\(|querySelector\s*\(|innerHTML\s*=)/.test(walletUiActions + walletAiController + walletAiChat));
check('Wallet AI can safely create/list/activate themes without CSS mutation', /type: 'create_theme'/.test(walletAiController) && /type: 'list_themes'/.test(walletAiController) && /createTheme\(action\.name\)/.test(walletAiChat) && /No CSS source files were edited/.test(walletAiChat));
check('High-risk action policy requires trusted verification', /prepare_payment/.test(walletUiActions) && /request_withdrawal/.test(walletUiActions) && /prepare_investment_order/.test(walletUiActions) && /change_sensitive_setting/.test(walletUiActions) && /remove_payment_method/.test(walletUiActions) && /requiresTrustedVerification/.test(walletUiActions));
check('Secure PIN modal isolates and clears the secret before authorization result handling', /const ephemeralSecret = secret/.test(secureAuthorizationModal) && /setSecret\(''\)/.test(secureAuthorizationModal) && /onAuthorized\?\.\('authorization_success'\)/.test(secureAuthorizationModal) && !/(localStorage|appendAiMessage|console\.)/.test(secureAuthorizationModal));
check('Trusted authorization contract sends PIN only to security endpoint', /\/v1\/security\/authorizations/.test(securityApi) && /pin:\s*input\.secret/.test(securityApi) && !/(localStorage|console\.|analytics)/.test(securityApi));
check('Wallet AI conversation is session-only and explicitly clearable', /clearAiChat/.test(uiStore) && /Clear conversation/.test(walletAiChat) && !/(indexedDB|conversation-history|chat-history)/i.test(uiStore + walletAiChat));
check('Financial AI intent previews before navigation and never reports fake success', /kind: 'action-preview'/.test(walletAiChat) && /Nothing has been sent/.test(walletAiChat) && /Pending WALLET quote/.test(walletAiChat));
check('Secure and theme UI are responsive and reduced-motion aware', /@media \(max-width: 520px\)/.test(styles) && /prefers-reduced-motion/.test(styles) && /secure-auth-modal/.test(styles) && /saved-theme-card/.test(styles));

const productionFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (rel === path.join('src', 'dev-fixtures')) continue;
      walk(rel);
    } else if (/\.(?:js|jsx|ts|tsx)$/.test(entry.name)) productionFiles.push(rel);
  }
}
walk('src');
const productionSource = productionFiles.map(read).join('\n');
check('Legacy sample counterparties absent from production runtime', !/(Acme Corp|Delta Airlines|Nobu Downtown|Demo Checking|VISA Credit · DEMO)/.test(productionSource));
check('Legacy hardcoded headline balances absent from production runtime', !/(142[, _]?850|142[, _]?500|84[, _]?230|12[, _]?450)/.test(productionSource));
check('Customer-facing source has no WALLET version suffix or retired AI labels', !/(WALLET\s+v\d|Generation 1|Budget Buddy|AI Console|AI Guardian)/i.test(productionSource));
check('No backend fetch scattered through views/components', !productionFiles.filter((file) => /src[\\/]views|src[\\/]components/.test(file)).map(read).join('\n').match(/fetch\s*\(/));

check('Electron model seed excludes a fake GGUF binary', !exists('Wallet GGUF/wallet-model.gguf') && /"sha256": null/.test(read('Wallet GGUF/model-manifest.json')) && /"enabled": false/.test(read('Wallet GGUF/model-manifest.json')));
check('Demo dependency injection is disabled in production', /developmentMode:\s*dependencies\.developmentMode \?\? import\.meta\.env\.DEV/.test(serverStore) && /demoMode:\s*\(dependencies\.developmentMode \?\? import\.meta\.env\.DEV\) &&/.test(serverStore));
check('Account-scoped cards/banks/sessions carry identity fields', /paymentCardSchema[\s\S]*accountId/.test(types) && /bankAccountSchema[\s\S]*accountId/.test(types) && /securitySessionSchema[\s\S]*userId[\s\S]*accountId/.test(types));
check('Strict TypeScript modules contain no explicit any', !productionFiles.filter((file) => /\.tsx?$/.test(file)).map(read).join('\n').match(/\bany\b/));

const localImportFailures = [];
const candidatesFor = (base) => [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.jsx`, `${base}.json`, path.join(base, 'index.ts'), path.join(base, 'index.tsx'), path.join(base, 'index.js'), path.join(base, 'index.jsx')];
for (const file of productionFiles) {
  const source = read(file);
  const importPattern = /(?:from\s*|import\s*\()(['"])([^'"]+)\1/g;
  for (const match of source.matchAll(importPattern)) {
    const specifier = match[2];
    if (!(specifier.startsWith('@/') || specifier.startsWith('./') || specifier.startsWith('../'))) continue;
    const base = specifier.startsWith('@/')
      ? path.join(root, 'src', specifier.slice(2))
      : path.resolve(path.join(root, path.dirname(file)), specifier);
    if (!candidatesFor(base).some((candidate) => fs.existsSync(candidate))) localImportFailures.push(`${file} -> ${specifier}`);
  }
}
check('All local frontend imports resolve to repository files', localImportFailures.length === 0);
if (localImportFailures.length) console.log(`Missing local imports: ${localImportFailures.join(', ')}`);

const failed = checks.filter((item) => !item.pass);
for (const item of checks) console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${item.name}`);
console.log(`\n${checks.length - failed.length}/${checks.length} static architecture checks passed.`);
if (failed.length) process.exit(1);
