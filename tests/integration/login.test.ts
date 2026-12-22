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
			cookies,
			getClientAddress: () => '10.0.0.1'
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

describe('limitation des tentatives de connexion', () => {
	async function setup() {
		temporaryDirectory = await mkdtemp(join(tmpdir(), 'folio-throttle-test-'));
		const path = join(temporaryDirectory, 'app.sqlite');
		const migrationDatabase = new Database(path);
		await applyMigrations(migrationDatabase, migrationsDirectory);
		migrationDatabase.close();
		process.env.DATABASE_PATH = path;
		vi.resetModules();
		const [{ db, sqlite }, { loginAttempts, users }, { hashPassword }, { actions }] = await Promise.all([
			import('../../src/lib/server/db'),
			import('../../src/lib/server/db/schema'),
			import('../../src/lib/server/auth/password'),
			import('../../src/routes/login/+page.server')
		]);
		closeDatabase = () => sqlite.close();
		const credentials = await hashPassword('bon-mot-de-passe');
		db.insert(users).values({ id: 'user-1', username: 'alice', passwordHash: credentials.hash, passwordSalt: credentials.salt, role: 'user', isActive: true, createdAt: new Date().toISOString() }).run();
		/** HTTP status of one attempt (303: signed in). */
		const login = async (username: string, password: string, address = '10.0.0.1'): Promise<number> => {
			try {
				const result = await actions.default!({
					request: new Request('http://localhost/login', { method: 'POST', body: new URLSearchParams({ username, password }) }),
					cookies: { set: vi.fn() },
					getClientAddress: () => address
				} as never);
				return (result as { status: number }).status;
			} catch (thrown) {
				return (thrown as { status: number }).status;
			}
		};
		const fail = async (username: string, times: number, address?: string) => {
			for (let index = 0; index < times; index++) await login(username, 'faux', address);
		};
		const age = (minutes: number) => db.update(loginAttempts).set({ updatedAt: new Date(Date.now() - minutes * 60_000).toISOString() }).run();
		return { db, loginAttempts, login, fail, age };
	}

	it('n’évalue que cinq mots de passe parmi des essais simultanés', async () => {
		const { login } = await setup();
		const statuses = await Promise.all(Array.from({ length: 20 }, () => login('alice', 'faux')));
		expect(statuses.filter((status) => status === 400)).toHaveLength(5);
		expect(statuses.filter((status) => status === 429)).toHaveLength(15);
	});

	it('répond de la même façon pour un compte inconnu et un compte existant', async () => {
		const { login, fail } = await setup();
		await fail('fantome', 5);
		expect(await login('fantome', 'faux')).toBe(429);
		expect(await login('autre-fantome', 'faux')).toBe(400);
		expect(await login('alice', 'faux')).toBe(400);
		await fail('alice', 4);
		expect(await login('alice', 'faux')).toBe(429);
	});

	it('ne bloque pas le compte pour une autre adresse', async () => {
		const { login, fail } = await setup();
		await fail('alice', 5, '10.0.0.66');
		expect(await login('alice', 'bon-mot-de-passe', '10.0.0.66')).toBe(429);
		expect(await login('alice', 'bon-mot-de-passe', '10.0.0.1')).toBe(303);
	});

	it('regroupe les adresses IPv6 d’un même réseau /64', async () => {
		const { login, fail } = await setup();
		await fail('alice', 5, '2001:db8:1:2::1');
		expect(await login('alice', 'faux', '2001:db8:1:2:aaaa::9')).toBe(429);
		expect(await login('alice', 'faux', '2001:db8:1:3::1')).toBe(400);
	});

	it('repart de zéro une fois le délai écoulé', async () => {
		const { login, fail, age } = await setup();
		await fail('alice', 5);
		age(16);
		expect(await login('alice', 'faux')).toBe(400);
		expect(await login('alice', 'bon-mot-de-passe')).toBe(303);
	});

	it('efface les tentatives périmées des autres noms', async () => {
		const { db, loginAttempts, login, fail, age } = await setup();
		await fail('fantome', 2);
		age(16);
		await login('alice', 'faux');
		expect(db.select().from(loginAttempts).all().map((row) => row.username)).toEqual(['alice']);
	});
});
