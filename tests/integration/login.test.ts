import Database from 'better-sqlite3';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyMigrations } from '../../scripts/migration-lib.mjs';

const migrationsDirectory = resolve(fileURLToPath(new URL('../../migrations/', import.meta.url)));
let temporaryDirectory = '';
let closeDatabase: (() => void) | null = null;
const previousDatabasePath = process.env.DATABASE_PATH;

afterEach(async () => {
	closeDatabase?.();
	closeDatabase = null;
	if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
	temporaryDirectory = '';
	if (previousDatabasePath === undefined) delete process.env.DATABASE_PATH;
	else process.env.DATABASE_PATH = previousDatabasePath;
	vi.resetModules();
});

describe('action de connexion', () => {
	it('crée le premier administrateur et sa session pendant la configuration initiale', async () => {
		temporaryDirectory = await mkdtemp(join(tmpdir(), 'folio-setup-test-'));
		const path = join(temporaryDirectory, 'app.sqlite');
		const migrationDatabase = new Database(path);
		migrationDatabase.pragma('foreign_keys = ON');
		await applyMigrations(migrationDatabase, migrationsDirectory);
		migrationDatabase.close();
		process.env.DATABASE_PATH = path;
		vi.resetModules();

		const [{ db, sqlite }, { sessions, users }, { actions }] = await Promise.all([
			import('../../src/lib/server/db'),
			import('../../src/lib/server/db/schema'),
			import('../../src/routes/setup/+page.server')
		]);
		closeDatabase = () => sqlite.close();
		const cookies = { set: vi.fn() };
		await expect(actions.default!({
			request: new Request('http://localhost/setup', {
				method: 'POST',
				body: new URLSearchParams({ username: 'admin', password: 'motdepasse' })
			}),
			cookies
		} as never)).rejects.toMatchObject({ status: 303 });

		expect((await db.select().from(users).get())?.role).toBe('admin');
		expect(await db.select().from(sessions).all()).toHaveLength(1);
		expect(cookies.set).toHaveBeenCalledTimes(1);
	});

	it('enregistre un échec puis crée une session après une connexion valide', async () => {
		temporaryDirectory = await mkdtemp(join(tmpdir(), 'folio-login-test-'));
		const path = join(temporaryDirectory, 'app.sqlite');
		const migrationDatabase = new Database(path);
		migrationDatabase.pragma('foreign_keys = ON');
		await applyMigrations(migrationDatabase, migrationsDirectory);
		migrationDatabase.close();
		process.env.DATABASE_PATH = path;
		vi.resetModules();

		const [{ db, sqlite }, { loginAttempts, sessions, users }, { hashPassword }, { actions }] = await Promise.all([
			import('../../src/lib/server/db'),
			import('../../src/lib/server/db/schema'),
			import('../../src/lib/server/auth/password'),
			import('../../src/routes/login/+page.server')
		]);
		closeDatabase = () => sqlite.close();
		const credentials = await hashPassword('motdepasse-valide');
		await db.insert(users).values({
			id: 'user-1',
			username: 'alice',
			passwordHash: credentials.hash,
			passwordSalt: credentials.salt,
			role: 'admin',
			isActive: true,
			createdAt: new Date().toISOString()
		}).run();
		const cookies = { set: vi.fn() };
		const submit = (password: string) => actions.default!({
			request: new Request('http://localhost/login', {
				method: 'POST',
				body: new URLSearchParams({ username: 'alice', password })
			}),
			cookies
		} as never);

		const rejected = await submit('motdepasse-errone');
		expect(rejected).toMatchObject({ status: 400 });
		expect((await db.select().from(loginAttempts).get())?.failures).toBe(1);

		await expect(submit('motdepasse-valide')).rejects.toMatchObject({ status: 303 });
		expect(cookies.set).toHaveBeenCalledTimes(1);
		expect(await db.select().from(sessions).all()).toHaveLength(1);
		expect(await db.select().from(loginAttempts).all()).toHaveLength(0);
	});
});
