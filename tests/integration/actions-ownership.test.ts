import Database from 'better-sqlite3';
import { mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { asc, eq } from 'drizzle-orm';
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
	temporaryDirectory = await mkdtemp(join(tmpdir(), 'folio-actions-test-'));
	const path = join(temporaryDirectory, 'app.sqlite');
	const migrationDatabase = new Database(path);
	migrationDatabase.pragma('foreign_keys = ON');
	await applyMigrations(migrationDatabase, migrationsDirectory);
	migrationDatabase.close();
	process.env.DATABASE_PATH = path;
	vi.resetModules();

	const [{ db, sqlite }, schema, chapterActions, courseActions, semesterActions, { todayInTimeZone }] = await Promise.all([
		import('../../src/lib/server/db'),
		import('../../src/lib/server/db/schema'),
		import('../../src/lib/server/actions/chapters'),
		import('../../src/lib/server/actions/courses'),
		import('../../src/lib/server/actions/semesters'),
		import('../../src/lib/server/domain/semester')
	]);
	closeDatabase = () => sqlite.close();
	const { users, semesters, courses, chapters } = schema;
	const now = new Date().toISOString();

	const make = async (name: string) => {
		const userId = randomUUID();
		const semesterId = randomUUID();
		const courseId = randomUUID();
		const chapterIds = [randomUUID(), randomUUID(), randomUUID()];
		await db.insert(users).values({ id: userId, username: name, passwordHash: 'h', passwordSalt: 's', role: 'user', isActive: true, createdAt: now }).run();
		await db.insert(semesters).values({ id: semesterId, userId, name: `Q ${name}`, academicYear: null, startDate: '2026-09-01', breakDate: '2026-12-01', examStartDate: '2027-01-01', endDate: '2027-01-20', isArchived: false, createdAt: now, updatedAt: now }).run();
		await db.update(users).set({ activeSemesterId: semesterId }).where(eq(users.id, userId)).run();
		await db.insert(courses).values({ id: courseId, semesterId, name: `Cours ${name}`, position: 0, createdAt: now, updatedAt: now }).run();
		await db.insert(chapters).values(chapterIds.map((id, position) => ({ id, courseId, title: `Chap ${name} ${position}`, position, createdAt: now, updatedAt: now }))).run();
		const user = await db.select().from(users).where(eq(users.id, userId)).get();
		return { user: user!, userId, semesterId, courseId, chapterIds };
	};
	const a = await make('alice');
	const b = await make('bob');

	const call = (action: (event: never) => unknown, user: { id: string }, entries: [string, string][]) => {
		const body = new URLSearchParams();
		for (const [key, value] of entries) body.append(key, value);
		const request = new Request('http://localhost/x', { method: 'POST', body });
		return action({ request, locals: { user } } as never) as Promise<any>;
	};
	const snapshot = () => JSON.stringify({
		users: db.select().from(users).orderBy(asc(users.id)).all(),
		semesters: db.select().from(semesters).orderBy(asc(semesters.id)).all(),
		courses: db.select().from(courses).orderBy(asc(courses.id)).all(),
		chapters: db.select().from(chapters).orderBy(asc(chapters.id)).all()
	});
	const chapterRow = (id: string) => db.select().from(chapters).where(eq(chapters.id, id)).get()!;
	return { db, schema, a, b, call, snapshot, chapterRow, today: todayInTimeZone(), chapterActions, courseActions, semesterActions };
}

const semesterFields = (): [string, string][] => [
	['name', 'Pirate'], ['academicYear', ''], ['startDate', '2026-09-01'], ['breakDate', '2026-12-01'], ['examStartDate', '2027-01-01'], ['endDate', '2027-01-20']
];

describe('isolation entre utilisateurs', () => {
	it('refuse à B toute action sur les chapitres de A (404) sans rien modifier', async () => {
		const t = await setup();
		const { chapterActions: c, a, b, call } = t;
		const [c1, c2] = a.chapterIds;
		const before = t.snapshot();
		const cases: [string, (event: never) => unknown, [string, string][]][] = [
			['updateChapterAxis', c.updateChapterAxis, [['chapterId', c1], ['axis', 'seen'], ['status', 'done']]],
			['updateChapterProgress', c.updateChapterProgress, [['chapterId', c1], ['seenStatus', 'done'], ['seenStartedOn', ''], ['seenCompletedOn', t.today], ['notesStatus', 'not_started'], ['notesStartedOn', ''], ['notesCompletedOn', ''], ['studyStatus', 'not_started'], ['studyStartedOn', ''], ['studyCompletedOn', '']]],
			['completeChapter', c.completeChapter, [['chapterId', c1]]],
			['bulkCompleteChapters', c.bulkCompleteChapters, [['chapterIds', c1], ['chapterIds', c2], ['target', 'all']]],
			['moveChapter', c.moveChapter, [['chapterId', c1], ['direction', 'down']]],
			['deleteChapter', c.deleteChapter, [['chapterId', c1]]],
			['deleteChapters', c.deleteChapters, [['chapterIds', c1], ['chapterIds', c2]]],
			['createChapter', c.createChapter, [['courseId', a.courseId], ['title', 'Intrus']]],
			['createChapters', c.createChapters, [['courseId', a.courseId], ['titles', 'Un\nDeux']]],
			['updateChapterWeights', c.updateChapterWeights, [['chapterIds', c1], ['pages', '10'], ['efforts', '2']]]
		];
		for (const [name, action, entries] of cases) {
			const result = await call(action, b.user, entries);
			expect(result.status, name).toBe(404);
			expect(t.snapshot(), name).toBe(before);
		}
	});

	it('traite bulkCompleteChapters en tout-ou-rien avec un id étranger', async () => {
		const t = await setup();
		const result = await t.call(t.chapterActions.bulkCompleteChapters, t.b.user, [['chapterIds', t.b.chapterIds[0]], ['chapterIds', t.a.chapterIds[0]], ['target', 'all']]);
		expect(result.status).toBe(404);
		expect(t.chapterRow(t.b.chapterIds[0]).seenStatus).toBe('not_started');
		expect(t.chapterRow(t.a.chapterIds[0]).seenStatus).toBe('not_started');
	});

	it('enregistre les pages et l’effort de plusieurs chapitres, en tout-ou-rien', async () => {
		const t = await setup();
		const [c1, c2] = t.a.chapterIds;
		const save = (entries: [string, string][]) => t.call(t.chapterActions.updateChapterWeights, t.a.user, entries);
		expect((await save([['chapterIds', c1], ['chapterIds', c2], ['pages', '200'], ['pages', ''], ['efforts', '1.5'], ['efforts', '2']])).ok).toBe(true);
		expect(t.chapterRow(c1)).toMatchObject({ pages: 200, effort: 1.5 });
		expect(t.chapterRow(c2)).toMatchObject({ pages: null, effort: 2 });

		const before = t.snapshot();
		for (const entries of [
			[['chapterIds', c1], ['pages', '10'], ['pages', '20'], ['efforts', '1']],
			[['chapterIds', c1], ['pages', '10'], ['efforts', '3']],
			[['chapterIds', c1], ['chapterIds', c1], ['pages', '10'], ['pages', '10'], ['efforts', '1'], ['efforts', '1']]
		] as [string, string][][]) expect((await save(entries)).status).toBe(400);
		expect((await save([['chapterIds', c1], ['chapterIds', t.b.chapterIds[0]], ['pages', '1'], ['pages', '1'], ['efforts', '1'], ['efforts', '1']])).status).toBe(404);
		expect(t.snapshot()).toBe(before);
	});

	it('garde les pages et l’effort quand on renomme sans les envoyer', async () => {
		const t = await setup();
		const [c1] = t.a.chapterIds;
		const update = (entries: [string, string][]) => t.call(t.chapterActions.updateChapter, t.a.user, [['chapterId', c1], ['title', 'Nouveau'], ...entries]);
		await update([['pages', '80'], ['effort', '0.5']]);
		await update([]);
		expect(t.chapterRow(c1)).toMatchObject({ title: 'Nouveau', pages: 80, effort: 0.5 });
		await update([['pages', '']]);
		expect(t.chapterRow(c1)).toMatchObject({ pages: null, effort: 0.5 });
	});

	it('lit les pages et l’effort d’une liste collée', async () => {
		const t = await setup();
		await t.call(t.chapterActions.createChapters, t.a.user, [['courseId', t.a.courseId], ['titles', 'Vecteurs | 200 | 1,5\nMatrices']]);
		const rows = t.db.select().from(t.schema.chapters).where(eq(t.schema.chapters.courseId, t.a.courseId)).all();
		expect(rows.find((row) => row.title === 'Vecteurs')).toMatchObject({ pages: 200, effort: 1.5 });
		expect(rows.find((row) => row.title === 'Matrices')).toMatchObject({ pages: null, effort: 1 });
	});

	it('traite deleteChapters en tout-ou-rien avec un id étranger', async () => {
		const t = await setup();
		const result = await t.call(t.chapterActions.deleteChapters, t.b.user, [['chapterIds', t.b.chapterIds[0]], ['chapterIds', t.a.chapterIds[0]]]);
		expect(result.status).toBe(404);
		expect(t.chapterRow(t.b.chapterIds[0])).toBeDefined();
		expect(t.chapterRow(t.a.chapterIds[0])).toBeDefined();
	});

	it('refuse à B toute action sur les cours et quadrimestres de A (404) sans rien modifier', async () => {
		const t = await setup();
		const { courseActions: co, semesterActions: s, a, b, call } = t;
		const before = t.snapshot();
		const cases: [string, (event: never) => unknown, [string, string][]][] = [
			['updateCourse', co.updateCourse, [['courseId', a.courseId], ['name', 'Pirate']]],
			['deleteCourse', co.deleteCourse, [['courseId', a.courseId]]],
			['createCourse', co.createCourse, [['semesterId', a.semesterId], ['name', 'Intrus']]],
			['createCourses', co.createCourses, [['semesterId', a.semesterId], ['names', 'Intrus']]],
			['updateSemester', s.updateSemester, [['semesterId', a.semesterId], ...semesterFields()]],
			['selectSemester', s.selectSemester, [['semesterId', a.semesterId]]],
			['archiveSemester', s.archiveSemester, [['semesterId', a.semesterId], ['archived', 'true']]],
			['deleteSemester', s.deleteSemester, [['semesterId', a.semesterId]]]
		];
		for (const [name, action, entries] of cases) {
			const result = await call(action, b.user, entries);
			expect(result.status, name).toBe(404);
			expect(t.snapshot(), name).toBe(before);
		}
	});
});

describe('actions de A sur ses propres ressources', () => {
	it('updateChapterAxis renseigne started_on puis completed_on en gardant started_on', async () => {
		const t = await setup();
		const id = t.a.chapterIds[0];
		const first = await t.call(t.chapterActions.updateChapterAxis, t.a.user, [['chapterId', id], ['axis', 'seen'], ['status', 'in_progress']]);
		expect(first).toMatchObject({ ok: true });
		let row = t.chapterRow(id);
		expect(row.seenStatus).toBe('in_progress');
		expect(row.seenStartedOn).toBe(t.today);
		expect(row.seenCompletedOn).toBeNull();

		const second = await t.call(t.chapterActions.updateChapterAxis, t.a.user, [['chapterId', id], ['axis', 'seen'], ['status', 'done']]);
		expect(second).toMatchObject({ ok: true });
		row = t.chapterRow(id);
		expect(row.seenStatus).toBe('done');
		expect(row.seenStartedOn).toBe(t.today);
		expect(row.seenCompletedOn).toBe(t.today);
	});

	it('completeChapter termine les trois axes', async () => {
		const t = await setup();
		const id = t.a.chapterIds[0];
		expect(await t.call(t.chapterActions.completeChapter, t.a.user, [['chapterId', id]])).toMatchObject({ ok: true });
		const row = t.chapterRow(id);
		expect([row.seenStatus, row.notesStatus, row.studyStatus]).toEqual(['done', 'done', 'done']);
		expect(row.seenCompletedOn).toBe(t.today);
		expect(row.notesCompletedOn).toBe(t.today);
		expect(row.studyCompletedOn).toBe(t.today);
	});

	it('bulkCompleteChapters ne termine que l’axe notes sur deux chapitres', async () => {
		const t = await setup();
		const [c1, c2, c3] = t.a.chapterIds;
		const result = await t.call(t.chapterActions.bulkCompleteChapters, t.a.user, [['chapterIds', c1], ['chapterIds', c2], ['target', 'notes']]);
		expect(result).toMatchObject({ ok: true });
		for (const id of [c1, c2]) {
			const row = t.chapterRow(id);
			expect(row.notesStatus).toBe('done');
			expect(row.notesCompletedOn).toBe(t.today);
			expect(row.seenStatus).toBe('not_started');
			expect(row.studyStatus).toBe('not_started');
		}
		expect(t.chapterRow(c3).notesStatus).toBe('not_started');
	});

	it('createChapters découpe les lignes, retire les puces et incrémente les positions', async () => {
		const t = await setup();
		const result = await t.call(t.chapterActions.createChapters, t.a.user, [['courseId', t.a.courseId], ['titles', '- Intro\n\n• Limites\n  Dérivées  ']]);
		expect(result).toMatchObject({ ok: true });
		const rows = t.db.select().from(t.schema.chapters).where(eq(t.schema.chapters.courseId, t.a.courseId)).orderBy(asc(t.schema.chapters.position)).all();
		const created = rows.slice(3);
		expect(created.map((row) => row.title)).toEqual(['Intro', 'Limites', 'Dérivées']);
		expect(created.map((row) => row.position)).toEqual([3, 4, 5]);
	});

	it('moveChapter échange l’ordre vers le haut et vers le bas', async () => {
		const t = await setup();
		const [c1, c2] = t.a.chapterIds;
		await t.call(t.chapterActions.moveChapter, t.a.user, [['chapterId', c1], ['direction', 'down']]);
		expect(t.chapterRow(c1).position).toBe(1);
		expect(t.chapterRow(c2).position).toBe(0);
		await t.call(t.chapterActions.moveChapter, t.a.user, [['chapterId', c1], ['direction', 'up']]);
		expect(t.chapterRow(c1).position).toBe(0);
		expect(t.chapterRow(c2).position).toBe(1);
	});

	it('updateCourse enregistre examDate, examTime et expectedChapterCount', async () => {
		const t = await setup();
		const result = await t.call(t.courseActions.updateCourse, t.a.user, [['courseId', t.a.courseId], ['name', 'Analyse'], ['examDate', '2027-01-10'], ['examTime', '09:30'], ['expectedChapterCount', '12']]);
		expect(result).toMatchObject({ ok: true });
		const course = t.db.select().from(t.schema.courses).where(eq(t.schema.courses.id, t.a.courseId)).get()!;
		expect(course).toMatchObject({ name: 'Analyse', examDate: '2027-01-10', examTime: '09:30', expectedChapterCount: 12 });
	});

	it('updateCourse refuse un examen avant le début du quadrimestre (400)', async () => {
		const t = await setup();
		const result = await t.call(t.courseActions.updateCourse, t.a.user, [['courseId', t.a.courseId], ['name', 'Analyse'], ['examDate', '2026-08-31']]);
		expect(result.status).toBe(400);
		expect(result.data.error).toBeTruthy();
		const course = t.db.select().from(t.schema.courses).where(eq(t.schema.courses.id, t.a.courseId)).get()!;
		expect(course.examDate).toBeNull();
		expect(course.name).not.toBe('Analyse');
	});

	it('setExamGrade enregistre 13,5 puis efface la note', async () => {
		const t = await setup();
		const grade = () => t.db.select().from(t.schema.courses).where(eq(t.schema.courses.id, t.a.courseId)).get()!.examGrade;
		const saved = await t.call(t.courseActions.setExamGrade, t.a.user, [['courseId', t.a.courseId], ['grade', '13,5']]);
		expect(saved).toMatchObject({ ok: true, message: 'Note enregistrée' });
		expect(grade()).toBe(13.5);
		const cleared = await t.call(t.courseActions.setExamGrade, t.a.user, [['courseId', t.a.courseId], ['grade', '']]);
		expect(cleared).toMatchObject({ ok: true, message: 'Note effacée' });
		expect(grade()).toBeNull();
	});

	it('setExamGrade refuse une note étrangère (404) sans rien modifier', async () => {
		const t = await setup();
		const before = t.snapshot();
		const result = await t.call(t.courseActions.setExamGrade, t.b.user, [['courseId', t.a.courseId], ['grade', '15']]);
		expect(result.status).toBe(404);
		expect(t.snapshot()).toBe(before);
	});

	it('setExamGrade refuse 21 et abc (400)', async () => {
		const t = await setup();
		const before = t.snapshot();
		for (const grade of ['21', 'abc']) {
			const result = await t.call(t.courseActions.setExamGrade, t.a.user, [['courseId', t.a.courseId], ['grade', grade]]);
			expect(result.status, grade).toBe(400);
		}
		expect(t.snapshot()).toBe(before);
	});

	it('createCourse crée le cours dans son quadrimestre puis redirige', async () => {
		const t = await setup();
		await expect(t.call(t.courseActions.createCourse, t.a.user, [['semesterId', t.a.semesterId], ['name', 'Algèbre']])).rejects.toMatchObject({ status: 303 });
		const rows = t.db.select().from(t.schema.courses).where(eq(t.schema.courses.semesterId, t.a.semesterId)).all();
		expect(rows.map((row) => row.name).sort()).toEqual(['Algèbre', 'Cours alice']);
	});

	it('deleteSemester supprime en cascade cours et chapitres et vide active_semester_id', async () => {
		const t = await setup();
		const result = await t.call(t.semesterActions.deleteSemester, t.a.user, [['semesterId', t.a.semesterId]]);
		expect(result).toMatchObject({ ok: true });
		const { users, semesters, courses, chapters } = t.schema;
		expect(t.db.select().from(semesters).where(eq(semesters.id, t.a.semesterId)).get()).toBeUndefined();
		expect(t.db.select().from(courses).where(eq(courses.id, t.a.courseId)).get()).toBeUndefined();
		expect(t.db.select().from(chapters).where(eq(chapters.courseId, t.a.courseId)).all()).toHaveLength(0);
		expect(t.db.select().from(users).where(eq(users.id, t.a.userId)).get()!.activeSemesterId).toBeNull();
		// B est intact
		expect(t.db.select().from(chapters).where(eq(chapters.courseId, t.b.courseId)).all()).toHaveLength(3);
		expect(t.db.select().from(users).where(eq(users.id, t.b.userId)).get()!.activeSemesterId).toBe(t.b.semesterId);
	});
});

describe('validation des actions', () => {
	it('createChapters refuse plus de 100 lignes (400)', async () => {
		const t = await setup();
		const titles = Array.from({ length: 101 }, (_, index) => `Chapitre ${index + 1}`).join('\n');
		const result = await t.call(t.chapterActions.createChapters, t.a.user, [['courseId', t.a.courseId], ['titles', titles]]);
		expect(result.status).toBe(400);
		expect(t.db.select().from(t.schema.chapters).where(eq(t.schema.chapters.courseId, t.a.courseId)).all()).toHaveLength(3);
	});
});
