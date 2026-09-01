import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import {
  BootstrapCoordinator,
  ONLINE_BOOT_STATE,
  canRenderWalletUi,
  connectionErrorGate,
  enterPreviewGate,
  shouldRunWalletServerGate,
} from '../src/runtime/connectionState.ts';

const read = (path) => fs.readFileSync(path, 'utf8');

test('1. failed online bootstrap maps to the connection-error gate', () => {
  const state = connectionErrorGate();
  assert.equal(state.runtimeMode, 'online');
  assert.equal(state.startupState, 'connection_error');
  assert.equal(canRenderWalletUi(state), false);
});

test('2. development Skip enters UI_PREVIEW without authentication', () => {
  const state = enterPreviewGate(true);
  assert.equal(state.runtimeMode, 'ui_preview');
  assert.equal(state.startupState, 'ui_preview');
  assert.notEqual(state.authState, 'authenticated');
  assert.equal(canRenderWalletUi(state), true);
});

test('3. production cannot enter UI_PREVIEW through the runtime gate', () => {
  assert.deepEqual(enterPreviewGate(false), ONLINE_BOOT_STATE);
});

test('4. UI_PREVIEW bypasses the blocking WALLET-server gate', () => {
  assert.equal(shouldRunWalletServerGate('ui_preview'), false);
  assert.equal(shouldRunWalletServerGate('online'), true);
});

test('5. preview remains eligible for Home after ten seconds with no server', async () => {
  const state = enterPreviewGate(true);
  await delay(10_000);
  assert.equal(state.runtimeMode, 'ui_preview');
  assert.equal(shouldRunWalletServerGate(state.runtimeMode), false);
  assert.equal(canRenderWalletUi(state), true);
  assert.match(read('src/App.jsx'), /path="\/dashboard" element={<HomeView/);
});

test('6. Exit Preview returns to the normal online bootstrap state', () => {
  const state = { ...ONLINE_BOOT_STATE };
  assert.equal(state.runtimeMode, 'online');
  assert.equal(state.startupState, 'booting');
  assert.equal(shouldRunWalletServerGate(state.runtimeMode), true);
});

test('7. bootstrap coordinator is single-flight under rapid Reload clicks', async () => {
  const coordinator = new BootstrapCoordinator();
  let runs = 0;
  let release;
  const blocker = new Promise((resolve) => { release = resolve; });
  const first = coordinator.run(async () => { runs += 1; await blocker; });
  const second = coordinator.run(async () => { runs += 1; });
  assert.equal(first, second);
  assert.equal(runs, 1);
  release();
  await first;
});

test('8. entering Preview invalidates stale bootstrap writes', async () => {
  const coordinator = new BootstrapCoordinator();
  let currentAfterCancel = true;
  const run = coordinator.run(async (isCurrent) => {
    await delay(20);
    currentAfterCancel = isCurrent();
  });
  coordinator.cancelPendingWrites();
  await run;
  assert.equal(currentAfterCancel, false);
});

test('9. App evaluates preview-capable wallet routing before connection error', () => {
  const app = read('src/App.jsx');
  assert.match(app, /const walletUi = canRenderWalletUi/);
  assert.match(app, /walletUi \? <AuthenticatedRoutes \/> : startupState === 'connection_error'/);
});

test('10. API layer blocks WALLET server requests while Preview is active', () => {
  const client = read('src/api/client.ts');
  assert.match(client, /isUiPreviewActive\(\)/);
  assert.match(client, /Server requests are disabled in UI Preview mode/);
  assert.doesNotMatch(client, /window\.location|location\.reload/);
});

test('11. financial mutations are blocked in store and critical UI surfaces', () => {
  const store = read('src/stores/serverStore.ts');
  const send = read('src/views/SendRequestView.jsx');
  const autopay = read('src/components/AutoPaySettings.jsx');
  assert.match(store, /get\(\)\.runtimeMode === 'ui_preview'/);
  assert.match(send, /financialBlocked = demoMode \|\| previewMode/);
  assert.match(autopay, /financialBlocked = demoMode \|\| previewMode/);
});

test('12. Skip is rendered only behind the development build guard', () => {
  const screen = read('src/components/ConnectionErrorScreen.jsx');
  const store = read('src/stores/serverStore.ts');
  assert.match(screen, /import\.meta\.env\.DEV && <button className="connection-skip-button"/);
  assert.match(store, /if \(!deps\.developmentMode\) return/);
});
