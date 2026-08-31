import assert from 'node:assert/strict';
import { BRAND_THEME_ID } from '../src/data/themes.js';
import { createSavedTheme, isBuiltInTheme, normalizeThemePreference } from '../src/themes/themeModel.ts';
import { assertWalletUiAction, dispositionForAction, requiresTrustedVerification } from '../src/ai/uiActions.ts';

const matrix = createSavedTheme('Matrix Green', {
  background: '#000000', backgroundSecondary: '#101010', surface: '#151515', text: '#00FF66', textSecondary: '#80B894', accent: '#00FF66', border: '#1B6B3C', selection: '#075E2C', selectionText: '#FFFFFF', buttonHover: '#23FF7B', success: '#10B981', warning: '#F59E0B', danger: '#EF4444',
}, 'custom-matrix');
const blue = createSavedTheme('My Blue Theme', { accent: '#4287F5' }, 'custom-blue');
const stored = normalizeThemePreference({ schemaVersion: 4, activeThemeId: matrix.id, customThemes: [matrix, blue], userSelected: true, manualChangeAt: new Date().toISOString() });
const reloaded = normalizeThemePreference(JSON.parse(JSON.stringify(stored)));
assert.equal(reloaded.activeThemeId, 'custom-matrix');
assert.deepEqual(reloaded.customThemes.map((theme) => theme.name), ['Matrix Green', 'My Blue Theme']);
assert.equal(reloaded.customThemes[0].tokens.accent, '#00FF66');
assert.equal(isBuiltInTheme(BRAND_THEME_ID), true);
assert.equal(isBuiltInTheme(matrix.id), false);

const legacy = normalizeThemePreference({ activeTheme: 'custom', custom: { background: '#000000', card: '#111111', text: '#00FF66', accent: '#00FF66', border: '#225533', selection: '#114422', selectionText: '#FFFFFF' } });
assert.equal(legacy.customThemes.length, 1);
assert.equal(legacy.activeThemeId, 'custom-migrated');

const safe = { type: 'create_theme', name: 'Matrix Green', tokens: { accent: '#00FF66' } };
assertWalletUiAction(safe);
assert.equal(dispositionForAction(safe), 'safe_ui');
assert.equal(requiresTrustedVerification(safe), false);
const payment = { type: 'prepare_payment', recipientQuery: 'John', amountMinor: 200000, currency: 'INR' };
assertWalletUiAction(payment);
assert.equal(dispositionForAction(payment), 'financial_preview');
assert.equal(requiresTrustedVerification(payment), true);
assert.throws(() => assertWalletUiAction({ type: 'run_javascript', script: 'alert(1)' }), /not whitelisted/);
assert.throws(() => assertWalletUiAction({ type: 'create_theme', name: 'Bad', tokens: { accent: 'expression(alert(1))' } }), /whitelisted six-digit hex/);

console.log('UI control self-test passed: saved-theme persistence/migration, protected built-ins, whitelisted actions, and high-risk gating.');
