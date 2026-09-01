import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { getDbPool, closeDbPool } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedTestData } from '../src/db/seed.js';
import { ApiCredentialService, WebhookService } from '../src/services/developer.service.js';
import { buildServer } from '../src/app.js';

describe('FinTech Security & Invariant Test Suite', () => {
  beforeEach(async () => {
    await runMigrations();
    await seedTestData();
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it('rejects header spoofing and dev actor injection when NODE_ENV=production', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.WALLET_DEV_ACTOR_ENABLED;

    const server = buildServer();
    const response = await server.inject({
      method: 'GET',
      url: '/api/v1/wallet',
      headers: { 'X-User-Id': 'victim_user_id' },
    });

    expect(response.statusCode).toBe(403);
    const body = JSON.parse(response.body);
    expect(body.error.code).toBe('FORBIDDEN');

    process.env.NODE_ENV = 'test';
    process.env.WALLET_DEV_ACTOR_ENABLED = 'true';
  });

  it('prohibits SSRF via dangerous Webhook URLs', () => {
    const dangerousUrls = [
      'http://127.0.0.1/admin',
      'http://localhost/webhooks',
      'http://169.254.169.254/latest/meta-data/',
      'http://10.0.0.5/internal',
      'http://192.168.1.1/router',
      'http://172.16.0.1/secret',
    ];

    dangerousUrls.forEach(url => {
      expect(WebhookService.isUrlSafe(url)).toBe(false);
    });

    expect(WebhookService.isUrlSafe('https://hooks.stripe.com/test')).toBe(true);
  });

  it('never stores raw plaintext API secrets in the database', async () => {
    const cred = await ApiCredentialService.createCredential({
      userId: 'usr_dev_alice_1000000000000',
      accountId: 'acct_dev_alice_10000000000',
      walletId: 'wal_dev_alice_100000000000',
      assuranceLevel: 2,
      scopes: ['payments:create'],
      environment: 'test',
    }, {
      name: 'Audit Key',
      scopes: ['payments:create'],
    });

    const pool = getDbPool();
    const res = await pool.query(`SELECT secret_hash FROM api_credentials WHERE id = $1`, [cred.credentialId]);
    expect(res.rows[0].secret_hash).not.toBe(cred.secretPlaintext);
    expect(res.rows[0].secret_hash).toHaveLength(64); // SHA-256 hex string
  });
});
