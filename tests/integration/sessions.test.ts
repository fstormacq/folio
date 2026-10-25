import Database from 'better-sqlite3';
import { mkdtemp, rm } from 'node:fs/promises';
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

describe('sessions des comptes', () => {
	it('stocke une empreinte par utilisateur et invalide ses anciennes sessions à la reconnexion', async () => {
		temporaryDirectory = await mkdtemp(join(tmpdir(), 'folio-session-test-'));
		const path = join(temporaryDirectory, 'app.sqlite');
		const migrationDatabase = new Database(path);
		migrationDatabase.pragma('foreign_keys = ON');
		await applyMigrations(migrationDatabase, migrationsDirectory);
		migrationDatabase.close();
		process.env.DATABASE_PATH = path;
		vi.resetModules();

		const [{ db, sqlite }, { users, sessions, semesters, courses, chapters }, auth, ownership] = await Promise.all([
			import('../../src/lib/server/db'),
			import('../../src/lib/server/db/schema'),
			import('../../src/lib/server/auth/session'),
			import('../../src/lib/server/services/ownership')
		]);
		closeDatabase = () => sqlite.close();
		const now = new Date().toISOString();
		await db.insert(users).values([
			{ id: 'user-1', username: 'alice', passwordHash: 'hash', passwordSalt: 'salt', role: 'admin', isActive: true, createdAt: now },
			{ id: 'user-2', username: 'bob', passwordHash: 'hash', passwordSalt: 'salt', role: 'user', isActive: true, createdAt: now }
		]).run();
		await db.insert(semesters).values([
			{ id: 'sem-1', userId: 'user-1', name: 'Q1 Alice', academicYear: null, startDate: '2026-09-01', breakDate: '2026-12-01', examStartDate: '2027-01-01', endDate: '2027-01-20', isArchived: false, createdAt: now, updatedAt: now },
			{ id: 'sem-2', userId: 'user-2', name: 'Q1 Bob', academicYear: null, startDate: '2026-09-01', breakDate: '2026-12-01', examStartDate: '2027-01-01', endDate: '2027-01-20', isArchived: false, createdAt: now, updatedAt: now }
		]).run();
		await db.insert(courses).values([
			{ id: 'course-1', semesterId: 'sem-1', name: 'Alice course', universityCode: null, description: null, credits: null, position: 0, createdAt: now, updatedAt: now },
			{ id: 'course-2', semesterId: 'sem-2', name: 'Bob course', universityCode: null, description: null, credits: null, position: 0, createdAt: now, updatedAt: now }
		]).run();
		await db.insert(chapters).values([
			{ id: 'chapter-1', courseId: 'course-1', title: 'Alice chapter', position: 0, createdAt: now, updatedAt: now },
			{ id: 'chapter-2', courseId: 'course-2', title: 'Bob chapter', position: 0, createdAt: now, updatedAt: now }
		]).run();
		expect(ownership.semestersForUser('user-1').map((semester) => semester.id)).toEqual(['sem-1']);
		expect(ownership.semesterForUser('user-1', 'sem-2')).toBeUndefined();
		expect(ownership.courseForUser('user-1', 'sem-1', 'course-1')).toBeDefined();
		expect(ownership.courseForUser('user-1', 'sem-1', 'course-2')).toBeUndefined();
		expect(ownership.chapterForUser('user-1', 'sem-1', 'chapter-2')).toBeUndefined();

		const oldToken = auth.createSession('user-1');
		const otherUserToken = auth.createSession('user-2');
		expect(await db.select().from(sessions).all()).toHaveLength(2);
		expect((await db.select().from(sessions).where(eq(sessions.tokenHash, auth.hashSessionToken(oldToken))).get())?.tokenHash).not.toBe(oldToken);
		expect((await auth.userForSession(oldToken))?.username).toBe('alice');
		expect((await auth.userForSession(otherUserToken))?.username).toBe('bob');

		const newToken = auth.createSession('user-1', true);
		expect(await auth.userForSession(oldToken)).toBeNull();
		expect((await auth.userForSession(newToken))?.username).toBe('alice');
		expect((await auth.userForSession(otherUserToken))?.username).toBe('bob');
	});
});
