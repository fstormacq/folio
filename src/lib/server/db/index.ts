import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { schema } from './schema';

export type AppDatabase = BetterSQLite3Database<typeof schema>;

export function openDatabase(path = process.env.DATABASE_PATH ?? './data/app.sqlite') {
	if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true, mode: 0o700 });
	const client = new Database(path);
	client.pragma('foreign_keys = ON');
	client.pragma('journal_mode = WAL');
	client.pragma('synchronous = FULL');
	client.pragma('busy_timeout = 5000');
	const database = drizzle(client, { schema });
	return { client, database };
}

const opened = openDatabase();
export const sqlite = opened.client;
export const db = opened.database;
