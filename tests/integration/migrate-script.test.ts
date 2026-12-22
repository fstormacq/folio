import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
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
});
