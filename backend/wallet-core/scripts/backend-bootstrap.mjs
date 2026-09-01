import net from 'net';
import { getConfig } from '../src/config.js';
import { buildServer } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { getDbPool } from '../src/db/client.js';

async function checkPortAvailable(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, host);
  });
}

async function findAvailablePort(startPort: number, host: string, maxAttempts = 10): Promise<number> {
  for (let offset = 0; offset < maxAttempts; offset++) {
    const p = startPort + offset;
    if (await checkPortAvailable(p, host)) {
      return p;
    }
  }
  throw new Error(`No available port found in range ${startPort}-${startPort + maxAttempts - 1}`);
}

async function bootstrap() {
  console.log('============================================================');
  console.log(' WALLET BACKEND');
  console.log('============================================================\n');

  console.log('[CHECK] Source');
  console.log('        Ready');

  console.log('[CHECK] Node.js');
  console.log(`        ${process.version}`);

  const config = getConfig();
  console.log('[CHECK] Configuration');
  console.log(`        Mode: ${config.NODE_ENV}`);

  console.log('[CHECK] PostgreSQL');
  try {
    const pool = getDbPool();
    await pool.query('SELECT 1');
    console.log('        Connected');
  } catch (err: any) {
    console.error('        [ERROR] PostgreSQL unavailable:', err.message);
    console.error('        WALLET Core cannot start because the authoritative database is unavailable.');
    process.exit(1);
  }

  console.log('[CHECK] Migrations');
  try {
    await runMigrations();
    console.log('        Up to date');
  } catch (err: any) {
    console.error('        [ERROR] Migration failed:', err.message);
    process.exit(1);
  }

  let listenPort = config.PORT;
  if (config.NODE_ENV !== 'production') {
    listenPort = await findAvailablePort(config.PORT, config.HOST);
  }

  const server = buildServer();
  try {
    await server.listen({ port: listenPort, host: config.HOST });
    console.log('\n[START] API');
    console.log(`        http://${config.HOST}:${listenPort}`);
    console.log('\n[OK] WALLET backend ready');
    console.log('[START] Developer console');
    console.log('        Type npm run console in another terminal for sandbox interactive CLI\n');
  } catch (err: any) {
    console.error('        [ERROR] Failed to start HTTP server:', err.message);
    process.exit(1);
  }
}

bootstrap().catch((err) => {
  console.error('Bootstrap failed:', err);
  process.exit(1);
});
