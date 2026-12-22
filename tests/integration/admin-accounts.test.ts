import Database from 'better-sqlite3';
import { mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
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

async function setup() {
	temporaryDirectory = await mkdtemp(join(tmpdir(), 'folio-admin-test-'));
	const path = join(temporaryDirectory, 'app.sqlite');
	const migrationDatabase = new Database(path);
	migrationDatabase.pragma('foreign_keys = ON');
	await applyMigrations(migrationDatabase, migrationsDirectory);
	migrationDatabase.close();
	process.env.DATABASE_PATH = path;
	vi.resetModules();

	const [{ db, sqlite }, schema, page, { createSession }] = await Promise.all([
		import('../../src/lib/server/db'),
		import('../../src/lib/server/db/schema'),
		import('../../src/routes/admin/users/+page.server'),
		import('../../src/lib/server/auth/session')
	]);
	closeDatabase = () => sqlite.close();
	const { users, sessions, semesters, courses, chapters, loginAttempts } = schema;
	const actions = page.actions;

	const make = async (username: string, role: 'admin' | 'user', isActive = true) => {
		const id = randomUUID();
		await db.insert(users).values({ id, username, passwordHash: 'h', passwordSalt: 's', role, isActive, createdAt: new Date().toISOString() }).run();
		return db.select().from(users).where(eq(users.id, id)).get()!;
	};
	const row = (id: string) => db.select().from(users).where(eq(users.id, id)).get();
	const sessionCount = (id: string) => db.select().from(sessions).where(eq(sessions.userId, id)).all().length;
	const cookies = () => ({ set: vi.fn(), get: vi.fn(), delete: vi.fn() });
	const call = (name: 'createUser' | 'deleteUser' | 'setActive' | 'setRole' | 'resetPassword', user: { id: string; role: string }, fields: Record<string, string>, c = cookies()) => {
		const request = new Request('http://localhost/admin/users', { method: 'POST', body: new URLSearchParams(fields) });
		return actions[name]!({ request, locals: { user }, cookies: c } as never) as Promise<any>;
	};
	const seed = (userId: string) => {
		const now = new Date().toISOString();
		const semesterId = randomUUID();
		const courseId = randomUUID();
		const chapterId = randomUUID();
		db.insert(semesters).values({ id: semesterId, userId, name: 'S1', startDate: '2026-09-01', breakDate: '2026-12-20', examStartDate: '2027-01-05', endDate: '2027-01-30', createdAt: now, updatedAt: now }).run();
		db.insert(courses).values({ id: courseId, semesterId, name: 'Cours', createdAt: now, updatedAt: now }).run();
		db.insert(chapters).values({ id: chapterId, courseId, title: 'Chapitre', createdAt: now, updatedAt: now }).run();
		createSession(userId);
		return { semesterId, courseId, chapterId };
	};
	const counts = () => ({
		semesters: db.select().from(semesters).all().length,
		courses: db.select().from(courses).all().length,
		chapters: db.select().from(chapters).all().length,
		sessions: db.select().from(sessions).all().length
	});
	const seedAttempt = (username: string) => db.insert(loginAttempts).values({ username, address: '10.0.0.1', failures: 2, updatedAt: new Date().toISOString() }).run();
	const attempts = () => db.select().from(loginAttempts).all().map((a) => a.username);
	return { db, users, sessions, seed, counts, seedAttempt, attempts, make, row, sessionCount, cookies, call, createSession };
}

describe('administration des comptes', () => {
	describe('createUser', () => {
		it('crée un compte avec nom en minuscules et rôle', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			const result = await t.call('createUser', admin, { username: 'NewUser', password: 'motdepasse123', role: 'user' });
			expect(result).toEqual({ ok: true, message: 'Compte créé' });
			const created = t.db.select().from(t.users).where(eq(t.users.username, 'newuser')).get();
			expect(created?.role).toBe('user');
			expect(created?.isActive).toBe(true);
		});

		it('refuse un nom déjà utilisé avec 409', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			await t.make('doublon', 'user');
			const result = await t.call('createUser', admin, { username: 'Doublon', password: 'motdepasse123', role: 'user' });
			expect(result.status).toBe(409);
		});

		it('refuse un mot de passe trop court avec 400', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			const result = await t.call('createUser', admin, { username: 'court', password: 'abc', role: 'user' });
			expect(result.status).toBe(400);
			expect(t.db.select().from(t.users).where(eq(t.users.username, 'court')).get()).toBeUndefined();
		});
	});

	it('refuse toute action à un non-admin (403) sans rien modifier', async () => {
		const t = await setup();
		const user = await t.make('simple', 'user');
		const other = await t.make('autre', 'user');
		const before = JSON.stringify(t.db.select().from(t.users).all());
		const cases: [Parameters<typeof t.call>[0], Record<string, string>][] = [
			['createUser', { username: 'x1234', password: 'motdepasse123', role: 'admin' }],
			['setActive', { userId: other.id, active: 'false' }],
			['setRole', { userId: other.id, role: 'admin' }],
			['resetPassword', { userId: other.id, password: 'nouveaumdp123' }]
		];
		for (const [name, fields] of cases) {
			await expect(t.call(name, user, fields)).rejects.toMatchObject({ status: 403 });
		}
		expect(JSON.stringify(t.db.select().from(t.users).all())).toBe(before);
	});

	it('redirige un visiteur anonyme vers /login (303)', async () => {
		const t = await setup();
		await expect(t.call('setRole', undefined as never, { userId: 'x', role: 'admin' })).rejects.toMatchObject({ status: 303, location: '/login' });
	});

	describe('setActive', () => {
		it("désactive un autre compte et supprime ses sessions", async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			const target = await t.make('cible', 'user');
			t.createSession(target.id);
			expect(t.sessionCount(target.id)).toBe(1);
			const result = await t.call('setActive', admin, { userId: target.id, active: 'false' });
			expect(result).toEqual({ ok: true, message: 'Accès désactivé' });
			expect(t.row(target.id)?.isActive).toBe(false);
			expect(t.sessionCount(target.id)).toBe(0);
		});

		it('refuse à un admin de se désactiver lui-même (400)', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			await t.make('admin2', 'admin');
			const result = await t.call('setActive', admin, { userId: admin.id, active: 'false' });
			expect(result.status).toBe(400);
			expect(t.row(admin.id)?.isActive).toBe(true);
		});

		it('refuse de désactiver le dernier admin actif (400)', async () => {
			const t = await setup();
			const actor = await t.make('actor', 'admin');
			const target = await t.make('cible', 'admin');
			await t.db.update(t.users).set({ isActive: false }).where(eq(t.users.id, actor.id)).run();
			const result = await t.call('setActive', actor, { userId: target.id, active: 'false' });
			expect(result.status).toBe(400);
			expect(t.row(target.id)?.isActive).toBe(true);
		});

		it('désactive un admin quand un autre admin reste actif', async () => {
			const t = await setup();
			const actor = await t.make('actor', 'admin');
			const target = await t.make('cible', 'admin');
			const result = await t.call('setActive', actor, { userId: target.id, active: 'false' });
			expect(result.ok).toBe(true);
			expect(t.row(target.id)?.isActive).toBe(false);
		});

		it('renvoie 404 pour un compte inconnu', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			const result = await t.call('setActive', admin, { userId: 'inconnu', active: 'true' });
			expect(result.status).toBe(404);
		});
	});

	describe('deleteUser', () => {
		it('supprime un autre compte avec ses données en cascade et son login_attempts', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			const target = await t.make('cible', 'user');
			const bystander = await t.make('voisin', 'user');
			t.seed(target.id);
			t.seed(bystander.id);
			t.seedAttempt('cible');
			t.seedAttempt('voisin');
			expect(t.counts()).toEqual({ semesters: 2, courses: 2, chapters: 2, sessions: 2 });
			const result = await t.call('deleteUser', admin, { userId: target.id });
			expect(result).toEqual({ ok: true, message: 'Compte supprimé' });
			expect(t.row(target.id)).toBeUndefined();
			expect(t.counts()).toEqual({ semesters: 1, courses: 1, chapters: 1, sessions: 1 });
			expect(t.sessionCount(target.id)).toBe(0);
			expect(t.sessionCount(bystander.id)).toBe(1);
			expect(t.attempts()).toEqual(['voisin']);
			expect(t.row(bystander.id)).toBeDefined();
		});

		it('refuse à un admin de se supprimer lui-même (400)', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			await t.make('admin2', 'admin');
			t.seed(admin.id);
			const result = await t.call('deleteUser', admin, { userId: admin.id });
			expect(result.status).toBe(400);
			expect(t.row(admin.id)).toBeDefined();
			expect(t.counts()).toEqual({ semesters: 1, courses: 1, chapters: 1, sessions: 1 });
		});

		it('refuse de supprimer le dernier admin actif (400)', async () => {
			const t = await setup();
			const actor = await t.make('actor', 'admin');
			const target = await t.make('cible', 'admin');
			await t.db.update(t.users).set({ isActive: false }).where(eq(t.users.id, actor.id)).run();
			const result = await t.call('deleteUser', actor, { userId: target.id });
			expect(result.status).toBe(400);
			expect(t.row(target.id)).toBeDefined();
		});

		it('renvoie 404 pour un compte inconnu', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			const result = await t.call('deleteUser', admin, { userId: 'inconnu' });
			expect(result.status).toBe(404);
		});

		it('lève 403 pour un non-admin sans rien supprimer', async () => {
			const t = await setup();
			const user = await t.make('simple', 'user');
			const other = await t.make('autre', 'user');
			await expect(t.call('deleteUser', user, { userId: other.id })).rejects.toMatchObject({ status: 403 });
			expect(t.row(other.id)).toBeDefined();
		});
	});

	describe('setRole', () => {
		it('refuse de retirer son propre rôle admin (400)', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			await t.make('admin2', 'admin');
			const result = await t.call('setRole', admin, { userId: admin.id, role: 'user' });
			expect(result.status).toBe(400);
			expect(t.row(admin.id)?.role).toBe('admin');
		});

		it('rétrograde un autre admin quand un admin actif reste', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			const other = await t.make('autre', 'admin');
			const result = await t.call('setRole', admin, { userId: other.id, role: 'user' });
			expect(result).toEqual({ ok: true, message: 'Rôle mis à jour' });
			expect(t.row(other.id)?.role).toBe('user');
		});

		it('renvoie 404 pour un compte inconnu', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			const result = await t.call('setRole', admin, { userId: 'inconnu', role: 'user' });
			expect(result.status).toBe(404);
		});
	});

	describe('resetPassword', () => {
		it('lève le blocage de connexion du compte, et de lui seul', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			const target = await t.make('bob', 'user');
			t.seedAttempt('bob');
			t.seedAttempt('carol');
			await t.call('resetPassword', admin, { userId: target.id, password: 'nouveaumdp123' });
			expect(t.attempts()).toEqual(['carol']);
		});

		it("change le hash et le sel et supprime les sessions de la cible", async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			const target = await t.make('cible', 'user');
			t.createSession(target.id);
			const c = t.cookies();
			const result = await t.call('resetPassword', admin, { userId: target.id, password: 'nouveaumdp123' }, c);
			expect(result).toEqual({ ok: true, message: 'Mot de passe réinitialisé' });
			const after = t.row(target.id)!;
			expect(after.passwordHash).not.toBe('h');
			expect(after.passwordSalt).not.toBe('s');
			expect(t.sessionCount(target.id)).toBe(0);
			expect(c.set).not.toHaveBeenCalled();
		});

		it('crée une nouvelle session quand l’admin réinitialise son propre mot de passe', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			t.createSession(admin.id);
			t.createSession(admin.id);
			const c = t.cookies();
			const result = await t.call('resetPassword', admin, { userId: admin.id, password: 'nouveaumdp123' }, c);
			expect(result.ok).toBe(true);
			expect(c.set).toHaveBeenCalledTimes(1);
			expect(t.sessionCount(admin.id)).toBe(1);
		});

		it('refuse un mot de passe trop court (400) et un compte inconnu (404)', async () => {
			const t = await setup();
			const admin = await t.make('admin', 'admin');
			expect((await t.call('resetPassword', admin, { userId: admin.id, password: 'abc' })).status).toBe(400);
			expect((await t.call('resetPassword', admin, { userId: 'inconnu', password: 'nouveaumdp123' })).status).toBe(404);
		});
	});
});
