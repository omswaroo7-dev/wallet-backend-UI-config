import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'); const read=(f)=>fs.readFileSync(path.join(root,f),'utf8');
const checks=[
 ['profile drawer real scroll viewport',()=>/profile-drawer-body[^>]*tabIndex=\{0\}/.test(read('src/components/ProfileModal.jsx'))&&/\.profile-drawer-body \{[^}]*overflow-y:auto/.test(read('src/styles.css'))],
 ['profile AutoPay route',()=>read('src/components/ProfileModal.jsx').includes("navigate('/settings?tab=autopay')")],
 ['settings rail scrolling',()=>/\.settings-tabs \{[^}]*max-height:[^}]*overflow-y:auto/.test(read('src/styles.css'))],
 ['typography settings tab',()=>read('src/views/SettingsView.jsx').includes('Fonts & Typography')&&fs.existsSync(path.join(root,'src/components/TypographyManager.jsx'))],
 ['typography persistence',()=>read('src/stores/uiStore.ts').includes('setTypography')&&read('src/stores/uiStore.ts').includes('writeUiPrefs({ typography:next })')],
 ['font validation and userData storage',()=>read('electron/font-manager.mjs').includes('validateFontBuffer')&&read('electron/font-manager.mjs').includes("app.getPath('userData')")],
 ['web font allowlist safety',()=>read('electron/font-manager.mjs').includes('fonts.googleapis.com')&&read('electron/font-manager.mjs').includes("target.protocol !== 'https:'")],
 ['market reusable cards',()=>fs.existsSync(path.join(root,'src/components/ai/MarketCards.jsx'))&&read('src/components/WalletAIChat.jsx').includes('MarketMessageCards')],
 ['market deterministic arrows',()=>{const p=read('src/lib/marketPresentation.js');return p.includes("symbol: '↑'")&&p.includes("symbol: '↓'")&&p.includes("symbol: '→'");}],
 ['market polling cleanup',()=>{const p=read('src/components/ai/MarketCards.jsx');return p.includes('clearInterval')&&p.includes("removeEventListener('visibilitychange'");}],
 ['AutoPay duration control',()=>read('src/components/AutoPaySettings.jsx').includes('AutoPay Duration')&&fs.existsSync(path.join(root,'src/autopay/duration.js'))],
 ['AutoPay ten-year host validation',()=>read('runtime/autopay-scheduler.mjs').includes('AutoPay duration cannot exceed 10 years.')],
 ['NSIS themed installer config',()=>read('package.json').includes('installerSidebar.bmp')&&read('build/installer/installer.nsh').includes('Welcome to WALLET Setup')&&read('package.json').includes('LICENSE.txt')],
];
let passed=0; for(const [name,fn] of checks){try{if(fn()){console.log(`PASS ${name}`);passed++;}else console.log(`FAIL ${name}`);}catch(e){console.log(`FAIL ${name}: ${e.message}`);}} console.log(`${passed}/${checks.length} PASS`); if(passed!==checks.length)process.exitCode=1;
