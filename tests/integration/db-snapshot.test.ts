import Database from 'better-sqlite3';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = resolve('scripts/db-snapshot.mjs');

describe('copie et restauration de la base', () => {
	let root: string;
	let path: string;

	const run = (mode: string, input?: Buffer) =>
		spawnSync(process.execPath, [script, mode], { env: { ...process.env, DATABASE_PATH: path }, input: input ?? '' });
	const names = () => {
		const database = new Database(path);
		const rows = database.prepare('SELECT name FROM notes ORDER BY name').all().map((row) => (row as { name: string }).name);
		database.close();
		return rows;
	};

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'folio-snapshot-'));
		path = join(root, 'app.sqlite');
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	function seed() {
		const database = new Database(path);
		database.pragma('journal_mode = WAL');
		database.exec("CREATE TABLE schema_migrations (name TEXT); CREATE TABLE notes (name TEXT); INSERT INTO notes VALUES ('a')");
		return database;
	}

	it('inclut les écritures encore dans le journal, puis les restaure', () => {
		const open = seed();
		open.exec("INSERT INTO notes VALUES ('b')");
		const saved = run('save');
		expect(saved.status).toBe(0);
		open.exec("INSERT INTO notes VALUES ('c')");
		open.close();

		expect(run('check', saved.stdout).status).toBe(0);
		expect(run('restore', saved.stdout).status).toBe(0);
		expect(names()).toEqual(['a', 'b']);
		expect(statSync(path).mode & 0o777).toBe(0o600);
		expect(readdirSync(root)).toEqual(['app.sqlite']);
	});

	it('refuse une copie tronquée et laisse la base intacte', () => {
		seed().close();
		const saved = run('save').stdout;
		for (const broken of [saved.subarray(0, saved.length / 2), Buffer.alloc(0), Buffer.from('pas une base')]) {
			expect(run('check', broken).status).not.toBe(0);
			expect(run('restore', broken).status).not.toBe(0);
		}
		expect(names()).toEqual(['a']);
		expect(readdirSync(root)).toEqual(['app.sqlite']);
	});

	it('échoue sans rien créer quand la base n’existe pas', () => {
		expect(run('save').status).not.toBe(0);
		expect(existsSync(path)).toBe(false);
	});
});
