import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { getDbPool, closeDbPool } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedTestData } from '../src/db/seed.js';
import { ApiCredentialService, WebhookService } from '../src/services/developer.service.js';
import { getDevActorContext } from '../src/types/actor.js';

describe('Developer Credentials & Webhooks', () => {
  const actor = getDevActorContext();

  beforeEach(async () => {
    await runMigrations();
    await seedTestData();
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it('generates 256-bit API secret and verifies it against stored hash', async () => {
    const cred = await ApiCredentialService.createCredential(actor, {
      name: 'Test Partner Key',
      scopes: ['payments:create', 'refunds:create'],
    });

    expect(cred.secretPlaintext).toContain('wallet_test_sk_');
    expect(cred.secretPlaintext.length).toBeGreaterThan(60);

    const verified = await ApiCredentialService.verifySecret(cred.secretPlaintext);
    expect(verified).not.toBeNull();
    expect(verified?.accountId).toBe(actor.accountId);
    expect(verified?.scopes).toEqual(['payments:create', 'refunds:create']);

    const invalidVerif = await ApiCredentialService.verifySecret('wallet_test_sk_invalid_secret_key');
    expect(invalidVerif).toBeNull();
  });

  it('validates webhook destination URLs against SSRF', async () => {
    expect(await WebhookService.isUrlSafe('https://api.example.com/webhooks')).toBe(true);
    expect(await WebhookService.isUrlSafe('http://localhost:8080/hook')).toBe(false);
    expect(await WebhookService.isUrlSafe('http://127.0.0.1/hook')).toBe(false);
    expect(await WebhookService.isUrlSafe('http://10.0.0.1/hook')).toBe(false);
    expect(await WebhookService.isUrlSafe('http://169.254.169.254/latest/meta-data/')).toBe(false);
  });

  it('computes valid HMAC-SHA256 signature for webhooks', () => {
    const payload = JSON.stringify({ event: 'payment.completed' });
    const secret = 'whsec_test_secret_key_123';
    const timestamp = 1700000000;

    const sig = WebhookService.signPayload(payload, secret, timestamp);
    expect(sig).toHaveLength(64);

    const sig2 = WebhookService.signPayload(payload, secret, timestamp);
    expect(sig).toBe(sig2);
  });
});
