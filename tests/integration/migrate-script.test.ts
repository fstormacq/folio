import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import Database from 'better-sqlite3';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = resolve('scripts/migrate.mjs');

describe('script de migration', () => {
	let root: string;

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'folio-migrate-'));
	});

	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
	});

	it('crée le dossier et la base avec des droits réservés au propriétaire', () => {
		const folder = join(root, 'data');
		const database = join(folder, 'app.sqlite');

		execFileSync(process.execPath, [script], { env: { ...process.env, DATABASE_PATH: database }, stdio: 'pipe' });

		expect(statSync(folder).mode & 0o777).toBe(0o700);
		expect(statSync(database).mode & 0o777).toBe(0o600);
	});

	const run = (database: string) => execFileSync(process.execPath, [script], { env: { ...process.env, DATABASE_PATH: database }, stdio: 'pipe' });
	/** Puts the database back to the state it had before its last migration. */
	const forgetLastMigration = (path: string) => {
		const database = new Database(path);
		database.exec("DROP TABLE login_attempts; CREATE TABLE login_attempts (username TEXT); DELETE FROM schema_migrations WHERE name LIKE '0008%'");
		database.close();
	};

	it('copie la base avant d’appliquer une migration en attente', () => {
		const path = join(root, 'app.sqlite');
		run(path);
		forgetLastMigration(path);
		run(path);
		const copies = readdirSync(join(root, 'backups'));
		expect(copies).toHaveLength(1);
		const copy = new Database(join(root, 'backups', copies[0]), { readonly: true });
		expect(copy.prepare('SELECT count(*) AS n FROM schema_migrations').get()).toEqual({ n: 8 });
		copy.close();
	});

	it('ne copie ni une base neuve ni une base à jour', () => {
		const path = join(root, 'app.sqlite');
		run(path);
		run(path);
		expect(existsSync(join(root, 'backups'))).toBe(false);
	});

	it('garde les cinq dernières copies et ne touche pas aux autres fichiers', () => {
		const path = join(root, 'app.sqlite');
		run(path);
		mkdirSync(join(root, 'backups'));
		for (let index = 1; index <= 6; index++) writeFileSync(join(root, 'backups', `avant-migration-2020010${index}T000000Z.sqlite`), '');
		writeFileSync(join(root, 'backups', 'perso.sqlite'), '');
		forgetLastMigration(path);
		run(path);
		const files = readdirSync(join(root, 'backups')).sort();
		expect(files).toHaveLength(6);
		expect(files).toContain('perso.sqlite');
		expect(files).not.toContain('avant-migration-20200102T000000Z.sqlite');
		expect(files).toContain('avant-migration-20200103T000000Z.sqlite');
	});
});
