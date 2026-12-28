// Runs every file in database/migrations that has not run yet, in name order.
import { readdir, readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { env } from '../src/config/env.js';

const folder = new URL('./migrations/', import.meta.url);
const connection = await mysql.createConnection({ uri: env.DATABASE_URL, multipleStatements: true });

try {
  await connection.query(
    'CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(255) PRIMARY KEY, run_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)',
  );
  const [rows] = await connection.query('SELECT name FROM schema_migrations');
  const done = new Set(rows.map((row) => row.name));
  const pending = (await readdir(folder)).filter((name) => name.endsWith('.sql') && !done.has(name)).sort();

  for (const name of pending) {
    await connection.query(await readFile(new URL(name, folder), 'utf8'));
    await connection.query('INSERT INTO schema_migrations (name) VALUES (?)', [name]);
    console.log(`Migrated ${name}`);
  }
  if (!pending.length) console.log('Database is up to date');
} finally {
  await connection.end();
}
