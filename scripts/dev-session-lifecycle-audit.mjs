import fs from 'node:fs';

const dev = fs.readFileSync('scripts/electron-dev.mjs', 'utf8');
const main = fs.readFileSync('electron/main.mjs', 'utf8');
const start = fs.readFileSync('START.bat', 'utf8');

const checks = [
  ['Electron receives development supervisor PID', /WALLET_DEV_SUPERVISOR_PID:\s*String\(process\.pid\)/.test(dev)],
  ['Electron watches launcher supervisor liveness', /startLaunchSupervisorWatchdog/.test(main) && /process\.kill\(pid, 0\)/.test(main)],
  ['Supervisor loss quits Electron', /terminal\/supervisor closed; stopping Electron/.test(main) && /explicitQuit = true;\s*app\.quit\(\)/.test(main)],
  ['Closing foreground development window performs real quit', /foregroundDevelopment[\s\S]{0,600}explicitQuit = true;[\s\S]{0,80}app\.quit\(\)/.test(main)],
  ['Early user close publishes cancellation instead of startup failure', /userClosed:\s*true/.test(main) && /reason:\s*'user_closed'/.test(main)],
  ['Development supervisor treats early user close as success and never recovery-reopens', /readiness\?\.userClosed === true/.test(dev) && /process\.exit\(0\)/.test(dev)],
  ['Foreground development close bypasses AutoPay tray hiding', main.indexOf('if (foregroundDevelopment && !explicitBackgroundLaunch)') < main.indexOf("if (!explicitQuit && autoPayHost?.shouldKeepRunning?.())")],
  ['Window-all-closed quits every START.bat-managed foreground session', /foregroundDevelopment \|\| managedForegroundLaunch \|\|/.test(main)],
  ['Before-quit stops Guardian and AutoPay', /autoPayHost\?\.stop\?\.\(\)/.test(main) && /stopGuardian\(\)/.test(main)],
  ['Development supervisor stops Vite when Electron exits', /electron\.on\('exit'[\s\S]{0,300}terminateChildTree\(vite/.test(dev)],
  ['Windows child tree termination uses taskkill tree mode', /taskkill\.exe/.test(dev) && /'\/T'/.test(dev) && /'\/F'/.test(dev)],
  ['Vite death cannot leave Electron behind', /vite\.on\('exit'[\s\S]{0,260}terminateChildTree\(electron/.test(dev)],
  ['Terminal signals trigger session shutdown', /\['SIGINT', 'SIGTERM', 'SIGHUP'\]/.test(dev)],
  ['Packaged START.bat launch is supervised instead of detached', /WALLET_LAUNCH_SUPERVISOR_PID/.test(fs.readFileSync('scripts/wallet-bootstrap.mjs','utf8')) && /detached:\s*false/.test(fs.readFileSync('scripts/wallet-bootstrap.mjs','utf8'))],
  ['Direct packaged launches retain optional background AutoPay semantics', /directly launched packaged WALLET/.test(main) && /autoPayHost\?\.shouldKeepRunning/.test(main)],
  ['START.bat remains foreground-owned for source tree', /node\.exe "%~dp0scripts\\wallet-bootstrap\.mjs" %MODE%/.test(start) && !/start .*wallet-bootstrap/i.test(start)],
];
let passed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? '[PASS]' : '[FAIL]'} ${name}`);
  if (ok) passed += 1;
}
console.log(`\nDevelopment session lifecycle: ${passed}/${checks.length} PASS`);
if (passed !== checks.length) process.exitCode = 1;
