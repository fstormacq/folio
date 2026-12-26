import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyMigrations } from '../../scripts/migration-lib.mjs';
import type { Semester } from '../../src/lib/types';

const TODAY = '2027-01-08';
const previous = { db: process.env.DATABASE_PATH, url: process.env.OLLAMA_URL, model: process.env.AI_MODEL };
let root = '';
let close = () => {};

afterEach(() => {
	close();
	rmSync(root, { recursive: true, force: true });
	for (const [key, value] of [['DATABASE_PATH', previous.db], ['OLLAMA_URL', previous.url], ['AI_MODEL', previous.model]] as const) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
	vi.unstubAllGlobals();
	vi.resetModules();
});

const reply = (tasks: string[]) => ({ ok: true, status: 200, json: async () => ({ message: { content: JSON.stringify({ tasks }) } }) }) as Response;

/** Two courses with exams in 9 and 14 days: A has chapters A1 (40 p.) and A2 (30 p.), B has B1 (20 p.). */
async function setup(options: { ai?: boolean; tasks?: () => string[] } = {}) {
	root = mkdtempSync(join(tmpdir(), 'folio-day-'));
	process.env.DATABASE_PATH = join(root, 'app.sqlite');
	process.env.OLLAMA_URL = 'http://ollama:11434';
	delete process.env.AI_MODEL;
	const fetchMock = vi.fn(async () => reply(options.tasks?.() ?? ['T3', 'T1']));
	vi.stubGlobal('fetch', fetchMock);
	vi.resetModules();
	const [{ db, sqlite }, schema, service, settings] = await Promise.all([
		import('../../src/lib/server/db'), import('../../src/lib/server/db/schema'), import('../../src/lib/server/services/day-plan'), import('../../src/lib/server/services/ai-settings')
	]);
	close = () => sqlite.close();
	await applyMigrations(sqlite, resolve('migrations'));
	const stamps = { createdAt: 'x', updatedAt: 'x' };
	db.insert(schema.users).values({ id: 'u', username: 'u', passwordHash: 'h', passwordSalt: 's', createdAt: 'x' }).run();
	db.insert(schema.semesters).values({ id: 's', userId: 'u', name: 'Q1', startDate: '2026-09-14', breakDate: '2027-01-02', examStartDate: '2027-01-15', endDate: '2027-01-30', ...stamps }).run();
	const course = (id: string, examDate: string) => db.insert(schema.courses).values({ id, semesterId: 's', name: id, examDate, ...stamps }).run();
	course('A', '2027-01-17');
	course('B', '2027-01-22');
	const chapter = (id: string, courseId: string, position: number, pages: number, studiedOn: string | null = null) => db.insert(schema.chapters).values({
		id, courseId, title: id, position, pages, seenStatus: 'done', seenCompletedOn: '2026-12-01', notesStatus: 'done', notesCompletedOn: '2026-12-01',
		studyStatus: studiedOn ? 'done' : 'not_started', studyCompletedOn: studiedOn, ...stamps
	}).run();
	['2027-01-03', '2027-01-05', '2027-01-07'].forEach((date, index) => chapter(`A0${index}`, 'A', index, 20, date));
	chapter('A1', 'A', 3, 40);
	chapter('A2', 'A', 4, 30);
	chapter('B1', 'B', 0, 20);
	settings.saveAiSettings({ enabled: true, dailyPlan: { enabled: options.ai ?? false, model: 'm1' } });
	const semester = db.select().from(schema.semesters).get() as Semester;
	const finish = (id: string) => db.update(schema.chapters).set({ studyStatus: 'done', studyCompletedOn: TODAY }).where(eq(schema.chapters.id, id)).run();
	const peek = (today = TODAY) => service.peekDayPlan('u', semester, today);
	const shown = (plan: { tasks: { chapterId: string | null; done: boolean | null }[] } | null | undefined) => plan?.tasks.map((task) => `${task.chapterId}${task.done ? ' fait' : ''}`);
	return { db, schema, service, semester, fetchMock, finish, peek, shown, rows: () => db.select().from(schema.aiInsights).all() };
}

describe('suggestion du jour', () => {
	it('suit les règles sans IA, et la liste ne bouge pas quand on la coche', async () => {
		const t = await setup();
		const before = t.shown(t.peek()?.plan);
		expect(before).toEqual(['A1']);
		t.finish('A1');
		expect(t.shown(t.peek()?.plan)).toEqual(['A1 fait']);
		expect(t.peek()?.ai).toBeNull();
		expect(t.rows()).toHaveLength(0);
		expect(await t.service.generateDayPlan('u', t.semester, TODAY)).toBeNull();
		expect(t.fetchMock).not.toHaveBeenCalled();
	});

	it('recalcule à partir de ce qui reste, jusqu’au lendemain', async () => {
		const t = await setup();
		t.finish('A1');
		t.service.refreshDayPlan('u', t.semester, TODAY);
		expect(t.shown(t.peek()?.plan)![0]).toBe('A2');
		expect(t.rows()).toHaveLength(1);
		// Le lendemain, la liste stockée est ignorée.
		t.finish('A2');
		expect(t.peek('2027-01-09')?.plan.tasks.map((task) => task.label)).toEqual(['Étudier « B1 »', 'Réviser A']);
	});

	it('affiche les règles pendant que l’IA choisit, puis garde son choix', async () => {
		const t = await setup({ ai: true });
		expect(t.peek()).toMatchObject({ ai: { state: 'pending' }, plan: { byModel: false } });
		expect(t.fetchMock).not.toHaveBeenCalled();
		const plan = await t.service.generateDayPlan('u', t.semester, TODAY);
		expect(plan?.byModel).toBe(true);
		// Le modèle propose aussi A1, mais B1 remplit déjà la journée.
		expect(t.shown(plan)).toEqual(['B1']);
		t.finish('B1');
		expect(t.shown(t.peek()?.plan)).toEqual(['B1 fait']);
		expect(t.peek()?.ai).toBeNull();
		await t.service.generateDayPlan('u', t.semester, TODAY);
		expect(t.fetchMock).toHaveBeenCalledTimes(1);
	});

	it('redemande à l’IA après un recalcul', async () => {
		const t = await setup({ ai: true, tasks: () => ['T1'] });
		await t.service.generateDayPlan('u', t.semester, TODAY);
		t.finish('A1');
		t.service.refreshDayPlan('u', t.semester, TODAY);
		expect(t.peek()).toMatchObject({ ai: { state: 'pending' }, plan: { byModel: false } });
		const plan = await t.service.generateDayPlan('u', t.semester, TODAY);
		expect(t.shown(plan)).toEqual(['A2']);
		expect(t.fetchMock).toHaveBeenCalledTimes(2);
	});

	it('garde les règles quand la réponse de l’IA est inutilisable, sans insister', async () => {
		const t = await setup({ ai: true, tasks: () => ['T99'] });
		expect(await t.service.generateDayPlan('u', t.semester, TODAY)).toBeNull();
		expect(t.peek()).toMatchObject({ ai: null, plan: { byModel: false } });
		expect(t.peek()?.plan.tasks.length).toBeGreaterThan(0);
		expect(t.rows()).toHaveLength(0);
	});

	it('ne propose rien pendant les cours, et suit la suppression du quadrimestre', async () => {
		const t = await setup();
		expect(t.peek('2026-10-10')).toBeNull();
		t.service.refreshDayPlan('u', t.semester, TODAY);
		t.db.delete(t.schema.chapters).where(eq(t.schema.chapters.id, 'A1')).run();
		expect(t.shown(t.peek()?.plan)).not.toContain('A1');
		t.db.delete(t.schema.semesters).where(eq(t.schema.semesters.id, 's')).run();
		expect(t.rows()).toHaveLength(0);
	});
});
