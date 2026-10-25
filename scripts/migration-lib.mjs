import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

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
