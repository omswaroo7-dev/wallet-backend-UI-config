import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));
const source = {
  profile: read('src/components/ProfileModal.jsx'),
  settings: read('src/views/SettingsView.jsx'),
  styles: read('src/styles.css'),
  bridge: read('src/platform/desktopBridge.ts'),
  typography: read('src/components/TypographyManager.jsx'),
  marketCards: read('src/components/ai/MarketCards.jsx'),
  marketClient: read('src/lib/marketClient.js'),
  marketPresentation: read('src/lib/marketPresentation.js'),
  autopayUi: read('src/components/AutoPaySettings.jsx'),
  autopayRuntime: read('runtime/autopay-scheduler.mjs'),
  preview: read('src/runtime/uiPreview.ts'),
  apiClient: read('src/api/client.ts'),
  rendererMain: read('src/main.js'),
  app: read('src/App.jsx'),
  bootstrap: read('scripts/wallet-bootstrap.mjs'),
  compress: read('compress.bat'),
  electron: read('electron/main.mjs'),
};

const checks = [
  ['profile drawer uses a real bounded scroll viewport', /profile-drawer-body[^>]*tabIndex=\{0\}/.test(source.profile) && /\.profile-drawer\s*\{[^}]*grid-template-rows:\s*58px minmax\(0,1fr\)/s.test(source.styles) && /\.profile-drawer-body\s*\{[^}]*min-height:0;[^}]*overflow-y:auto;[^}]*overflow-x:hidden;[^}]*overscroll-behavior:contain/s.test(source.styles)],
  ['profile AutoPay reuses Settings route', /title="AutoPay"/.test(source.profile) && /navigate\('\/settings\?tab=autopay'\)/.test(source.profile)],
  ['settings category rail remains independently scrollable', /\.settings-tabs\s*\{[^}]*max-height:[^}]*overflow-y:auto;[^}]*overflow-x:hidden/s.test(source.styles) && /@media \(max-width:980px\).*grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/s.test(source.styles)],
  ['font bridge has no explicit any return types', !/Promise<any>|any\[\]|:\s*any\b/.test(source.bridge)],
  ['font import/download requires Chromium FontFace load before apply', /verifyLocalFont/.test(source.typography) && /await face\.load\(\)/.test(source.typography) && /bridge\.fonts\.remove\(.*\)\.catch/s.test(source.typography)],
  ['font safety remains local/allowlisted', /validateFontBuffer/.test(read('electron/font-manager.mjs')) && /app\.getPath\('userData'\)/.test(read('electron/font-manager.mjs')) && /target\.protocol !== 'https:'/.test(read('electron/font-manager.mjs')) && /fonts\.gstatic\.com/.test(read('electron/font-manager.mjs'))],
  ['market direction is numeric and accessible', source.marketPresentation.includes("value > 0 ? { key: 'up', symbol: '↑'") && source.marketPresentation.includes("key: 'down', symbol: '↓'") && source.marketPresentation.includes("key: 'flat', symbol: '→'") && source.marketCards.includes('aria-label={`${direction.label} ${Math.abs(Number(quote?.dayChangePercent) || 0).toFixed(2)} percent`}')],
  ['market high/low and peak/trough are deterministic', /marketSeriesStats/.test(source.marketPresentation) && /periodHigh/.test(source.marketClient) && /periodLow/.test(source.marketClient) && /peakPoint/.test(source.marketClient) && /troughPoint/.test(source.marketClient) && /market-extreme-label high/.test(source.marketCards) && /market-extreme-label low/.test(source.marketCards)],
  ['market hover tooltip exposes time/date and price without HTML injection', /market-sparkline-tooltip/.test(source.marketCards) && /onPointerEnter/.test(source.marketCards) && /activePoint\.time \? time\(activePoint\.time\)/.test(source.marketCards) && /money\(activePoint\.value, currency\)/.test(source.marketCards) && !/dangerouslySetInnerHTML/.test(source.marketCards + source.marketClient)],
  ['market polling fully stops while hidden and on unmount', /const clear = \(\) =>/.test(source.marketCards) && /document\.visibilityState === 'visible'/.test(source.marketCards) && /removeEventListener\('visibilitychange', syncVisibility\)/.test(source.marketCards) && /disposed = true; clear\(\)/.test(source.marketCards)],
  ['AutoPay duration uses concrete dates and ten-year host limit', /AutoPay Duration/.test(source.autopayUi) && /addCalendarDuration/.test(source.autopayUi) && /duration metadata requires a concrete end date/.test(source.autopayRuntime) && /AutoPay duration cannot exceed 10 years/.test(source.autopayRuntime)],
  ['UI Preview is development-only and blocks requests globally', /import\.meta\.env\.DEV && active/.test(source.preview) && /isUiPreviewActive\(\)/.test(source.apiClient) && /Server requests are disabled in UI Preview mode/.test(source.apiClient)],
  ['startup npm invocation is shell-safe and preserves the real child exit code', /npm-cli\.js/.test(source.bootstrap) && /shell:\s*false/.test(source.bootstrap) && /const childExitCode = normalizeExitCode\(code\)/.test(source.bootstrap)],
  ['npm activity indicator is truthful, in-process, and PowerShell-independent', /createNpmProgress/.test(source.bootstrap) && /npm does not expose exact registry percentage/.test(source.bootstrap) && /readline\.clearLine/.test(source.bootstrap) && !/powershell\.exe|npm-activity-progress\.ps1/i.test(source.bootstrap)],
  ['startup handles ENOSPC as a disk condition without retry storm', /outputLooksLikeNoSpace/.test(source.bootstrap) && /WALLET stopped without launching a second npm repair/.test(source.bootstrap) && /MIN_CLEAN_INSTALL_FREE_BYTES/.test(source.bootstrap)],
  ['renderer readiness has DOM proof independent of IPC', /startRendererDomProbe/.test(source.electron) && /childElementCount/.test(source.electron) && /walletRendererMounted/.test(source.electron) && /publishDevelopmentReady\('dom-probe'/.test(source.electron)],
  ['Guardian lifecycle is single-start guarded', /let guardianStartPromise = null/.test(source.electron) && /if \(guardianStartPromise\) return guardianStartPromise/.test(source.electron) && !/app\.whenReady\(\)[\s\S]{0,500}startGuardian\(/.test(source.electron)],
  ['Electron 35 console-message handler uses details event and redacts secrets', /webContents\.on\('console-message', \(details\) =>/.test(source.electron) && /redactLogText/.test(source.electron) && !/\(event,\s*level,\s*message,\s*line,\s*sourceId\)/.test(source.electron)],
  ['renderer release logs emit message-only errors instead of raw objects', /safeErrorMessage/.test(source.rendererMain) && !/console\.(?:error|warn)\([^\n]*,\s*error\b/.test(source.rendererMain + '\n' + source.app)],
  ['foreground window has visibility/on-screen recovery', /ensureForegroundWindowVisible/.test(source.electron) && /screen\.getAllDisplays\(\)/.test(source.electron) && /navigation-complete/.test(source.electron)],
  ['compress.bat stages instead of deleting source', /%TEMP%\\WALLET_COMPRESS_/.test(source.compress) && /robocopy "%ROOT%" "%STAGE_WALLET%"/.test(source.compress) && !/rmdir \/s \/q "%ROOT%"/i.test(source.compress)],
  ['compress.bat preserves NSIS installer source while excluding generated build tree', /XD[\s\S]*"build"/.test(source.compress) && /robocopy "%ROOT%\\build\\installer" "%STAGE_WALLET%\\build\\installer"/.test(source.compress)],
  ['compress.bat validates extracted ZIP and scans actual extracted artifact for secrets', /Expand-Archive/.test(source.compress) && /Secrets in extracted wallet\.zip/.test(source.compress) && /source-secret-scan\.ps1/.test(source.compress) && /build\\installer\\installer\.nsh/.test(source.compress)],
  ['NSIS standard-user license/theme configuration remains present', exists('build/installer/installer.nsh') && read('package.json').includes('"perMachine": false') && read('package.json').includes('"allowElevation": false') && read('package.json').includes('"license": "LICENSE.txt"') && read('package.json').includes('installerSidebar.bmp')],
];

let passed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (ok) passed += 1;
}
console.log(`\nGOST final deep audit: ${passed}/${checks.length} passed.`);
if (passed !== checks.length) process.exitCode = 1;
