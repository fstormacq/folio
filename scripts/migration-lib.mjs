import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const KEPT_COPIES = 5;
const copyName = /^avant-migration-\d{8}T\d{6}Z\.sqlite$/;

/** Copies a database that is about to be migrated. Returns the copy, or null when nothing is pending. */
export async function backupBeforeMigrations(database, migrationsDirectory, backupDirectory) {
	const known = database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'").get();
	// A new database has nothing to lose.
	if (!known) return null;
	const applied = new Set(database.prepare('SELECT name FROM schema_migrations').all().map((row) => row.name));
	const files = (await readdir(migrationsDirectory)).filter((name) => name.endsWith('.sql'));
	if (files.every((name) => applied.has(name))) return null;

	await mkdir(backupDirectory, { recursive: true, mode: 0o700 });
	const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
	const target = join(backupDirectory, `avant-migration-${stamp}.sqlite`);
	await database.backup(target);
	const copies = (await readdir(backupDirectory)).filter((name) => copyName.test(name)).sort();
	for (const name of copies.slice(0, -KEPT_COPIES)) await rm(join(backupDirectory, name));
	return target;
}

export async function applyMigrations(database, migrationsDirectory) {
	database.exec(`
		CREATE TABLE IF NOT EXISTS schema_migrations (
			name TEXT PRIMARY KEY NOT NULL,
			applied_at TEXT NOT NULL
		)
	`);

	const applied = new Set(database.prepare('SELECT name FROM schema_migrations').all().map((row) => row.name));
	const files = (await readdir(migrationsDirectory)).filter((name) => name.endsWith('.sql')).sort();
	const ran = [];

	for (const name of files) {
		if (applied.has(name)) continue;
		const sql = await readFile(resolve(migrationsDirectory, name), 'utf8');
		const apply = database.transaction(() => {
			database.exec(sql);
			database.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(name, new Date().toISOString());
		});
		apply();
		ran.push(name);
	}
	return ran;
}
