import Database from 'better-sqlite3';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMigrations, backupBeforeMigrations } from './migration-lib.mjs';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDirectory = resolve(projectRoot, 'migrations');
const databasePath = process.env.DATABASE_PATH ?? './data/app.sqlite';

// New folder and database files are private to the owner; existing ones keep their mode.
process.umask(0o077);
await mkdir(dirname(resolve(databasePath)), { recursive: true, mode: 0o700 });
const database = new Database(databasePath);
database.pragma('foreign_keys = ON');
database.pragma('journal_mode = WAL');
database.pragma('synchronous = FULL');
database.pragma('busy_timeout = 5000');

// A failed copy stops here: better not to start than to migrate without a way back.
const copy = await backupBeforeMigrations(database, migrationsDirectory, resolve(dirname(resolve(databasePath)), 'backups'));
if (copy) console.info(`Database copied to ${copy}`);
for (const name of await applyMigrations(database, migrationsDirectory)) console.info(`Applied migration ${name}`);

database.close();
