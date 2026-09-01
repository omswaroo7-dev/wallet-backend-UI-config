import { getConfig } from './config.js';
import { buildServer } from './app.js';
import { runMigrations } from './db/migrate.js';
import { seedTestData } from './db/seed.js';

async function start() {
  const config = getConfig();

  if (config.NODE_ENV === 'development') {
    await runMigrations();
    await seedTestData();
  }

  const server = buildServer();

  try {
    await server.listen({ port: config.PORT, host: config.HOST });
    console.log(`WALLET Core Backend running at http://${config.HOST}:${config.PORT}`);
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
}

start();
