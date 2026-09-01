import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { startGuardianServer } from './server.ts';
import { GuardianDatabase } from './database.ts';
import { GuardianEngine } from './engine.ts';

const token = process.env.WALLET_GUARDIAN_TOKEN || crypto.randomBytes(32).toString('base64url');
const firstPort = Number(process.env.WALLET_GUARDIAN_PORT || 47831);
const runtimeFile = process.env.WALLET_GUARDIAN_RUNTIME_FILE || path.resolve('.wallet-runtime/guardian.json');
const allowedOrigin = process.env.WALLET_GUARDIAN_ALLOWED_ORIGIN || undefined;
const databaseFile = process.env.WALLET_GUARDIAN_DB_FILE || undefined;
const database = new GuardianDatabase({ filename: databaseFile });
const guardianEngine = new GuardianEngine(database);

const { server, port, engine } = await startGuardianServer({ token, firstPort, allowedOrigin, engine: guardianEngine });
fs.mkdirSync(path.dirname(runtimeFile), { recursive: true, mode: 0o700 });
fs.writeFileSync(runtimeFile, JSON.stringify({ baseUrl: `http://127.0.0.1:${port}`, token, pid: process.pid, startedAt: new Date().toISOString() }), { mode: 0o600 });
console.log(`Guardian ready on 127.0.0.1:${port}`);

const shutdown = () => {
  try { if (fs.existsSync(runtimeFile)) fs.unlinkSync(runtimeFile); } catch {}
  server.close(() => { engine.database.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 1500).unref();
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
