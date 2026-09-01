import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const app = read('src/App.jsx');
const hub = read('src/views/WorkspaceHubView.jsx');
const settings = read('src/views/SettingsView.jsx');
const control = read('src/views/ControlCenterView.jsx');
const experience = read('src/views/ExperienceCenterView.jsx');
const home = read('src/views/HomeView.jsx');
const checks = [
  ['Workspace hub route', app.includes('path="/workspace"') && app.includes('WorkspaceHubView')],
  ['Home workspace launcher', home.includes("navigate('/workspace')")],
  ['Primary Home UI', app.includes('path="/dashboard"')],
  ['Activity / recovery UI', app.includes('path="/activity"') && app.includes('path="/activity/:id"')],
  ['Send / request UI', app.includes('path="/transfer/send"')],
  ['Goal Vaults UI', app.includes('path="/savings"')],
  ['Wallet AI UI', app.includes('path="/wallet-ai"')],
  ['Guardian UI', app.includes('path="/guardian"')],
  ['Money Map UI', app.includes('path="/guardian/money-map"')],
  ['AI spending UI', app.includes('path="/guardian/ai-spending"')],
  ['Monthly archive UI', app.includes('path="/guardian/archives"')],
  ['Wallet UI', app.includes('path="/wallet"')],
  ['Payment Control Center', app.includes('path="/wallet/controls"') && control.includes('FUNDS / REVIEW CENTER') && control.includes('RESOLUTION CENTER')],
  ['Support / business / developer / connections UI', app.includes('path="/wallet/experience"') && ['Support','Business','Developer','Connections'].every((value) => experience.includes(value))],
  ['Settings AutoPay UI', settings.includes("id: 'autopay'") && settings.includes('AutoPaySettings')],
  ['Settings GGUF model UI', settings.includes("id: 'model'") && settings.includes('WalletModelSettings')],
  ['Settings theme UI', settings.includes("id: 'theme'") && settings.includes('ThemeManager')],
  ['Settings privacy/security/payment/profile UI', ['personal','security','payments','privacy'].every((value) => settings.includes(`id: '${value}'`))],
  ['Workspace hub links every major surface', ['/dashboard','/activity','/transfer/send','/savings','/wallet-ai','/guardian','/guardian/money-map','/guardian/ai-spending','/guardian/archives','/wallet','/wallet/controls','/wallet/experience?tab=support','/settings?tab=autopay','/settings?tab=model','/settings?tab=theme'].every((value) => hub.includes(value))],
];
let failures = 0;
for (const [name, passed] of checks) { console.log(`${passed ? '[PASS]' : '[FAIL]'} ${name}`); if (!passed) failures += 1; }
console.log(`UI surface audit: ${checks.length - failures}/${checks.length} passed.`);
process.exitCode = failures ? 1 : 0;
