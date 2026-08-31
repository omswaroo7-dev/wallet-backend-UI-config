import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getDbPool, closeDbPool } from './client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function runMigrations(): Promise<void> {
  const pool = getDbPool();
  const migrationsDir = path.join(__dirname, '../../migrations');
  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();

  console.log(`Running ${files.length} SQL migrations...`);

  for (const file of files) {
    const filePath = path.join(migrationsDir, file);
    const sql = fs.readFileSync(filePath, 'utf8');
    console.log(`Executing migration: ${file}`);
    await pool.query(sql);
  }

  console.log('Migrations completed successfully.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then(() => closeDbPool())
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
