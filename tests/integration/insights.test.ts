import Database from 'better-sqlite3';
import { mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyMigrations } from '../../scripts/migration-lib.mjs';
import { examSession } from '../../src/lib/server/domain/exam-session';
import { planCourse } from '../../src/lib/server/domain/study-plan';
import type { CourseSummary } from '../../src/lib/types';

const migrationsDirectory = resolve(fileURLToPath(new URL('../../migrations/', import.meta.url)));
let temporaryDirectory = '';
let closeDatabase: (() => void) | null = null;
const previous = { db: process.env.DATABASE_PATH, url: process.env.OLLAMA_URL, model: process.env.AI_MODEL };
const TODAY = '2027-01-08';

const restore = (key: string, value: string | undefined) => {
	if (value === undefined) delete process.env[key];
	else process.env[key] = value;
};

afterEach(async () => {
	closeDatabase?.();
	closeDatabase = null;
	if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
	temporaryDirectory = '';
	restore('DATABASE_PATH', previous.db);
	restore('OLLAMA_URL', previous.url);
	restore('AI_MODEL', previous.model);
	vi.unstubAllGlobals();
	vi.resetModules();
});

const chat = (content: unknown) => ({ ok: true, status: 200, json: async () => ({ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }) }) as Response;

function makeCourse(studied = 2): CourseSummary {
	const chapters = Array.from({ length: 4 }, (_, index) => ({
		seenStatus: 'done', notesStatus: 'done', studyStatus: index < studied ? 'done' : 'not_started', studyCompletedOn: index < studied ? '2027-01-05' : null
	})) as Parameters<typeof planCourse>[0]['chapters'];
	const plan = planCourse({ chapters, expectedChapterCount: null, examDate: '2027-01-20', fallbackExamDate: '2027-01-20' }, TODAY);
	const progress = (done: number) => ({ done, inProgress: 0, total: 4, percent: done * 25 });
	return {
		id: 'course-1', name: 'Chimie', universityCode: null, description: null, credits: 5, examDate: '2027-01-20', examTime: null,
		expectedChapterCount: null, examGrade: null, chapterCount: 4,
		progress: { seen: progress(4), notes: progress(4), study: progress(studied) }, plan
	};
}

async function setup(fetchImpl: (...args: unknown[]) => Promise<Response> = async () => chat({ summary: 'Bien parti', nextStep: 'Étudie le chapitre 3' })) {
	temporaryDirectory = await mkdtemp(join(tmpdir(), 'folio-insights-test-'));
	const path = join(temporaryDirectory, 'app.sqlite');
	const migrationDatabase = new Database(path);
	migrationDatabase.pragma('foreign_keys = ON');
	await applyMigrations(migrationDatabase, migrationsDirectory);
	migrationDatabase.close();
	process.env.DATABASE_PATH = path;
	process.env.OLLAMA_URL = 'http://ollama:11434';
	delete process.env.AI_MODEL;
	const fetchMock = vi.fn(fetchImpl);
	vi.stubGlobal('fetch', fetchMock);
	vi.resetModules();

	const [{ db, sqlite }, schema, insights, settings] = await Promise.all([
		import('../../src/lib/server/db'),
		import('../../src/lib/server/db/schema'),
		import('../../src/lib/server/services/insights'),
		import('../../src/lib/server/services/ai-settings')
	]);
	closeDatabase = () => sqlite.close();
	const userId = randomUUID();
	db.insert(schema.users).values({ id: userId, username: 'u', passwordHash: 'h', passwordSalt: 's', role: 'user', isActive: true, createdAt: new Date().toISOString() }).run();
	const enable = (over: Partial<{ enabled: boolean; session: boolean; course: boolean; model: string }> = {}) => settings.saveAiSettings({
		enabled: over.enabled ?? true,
		sessionMessages: { enabled: over.session ?? true, model: over.model ?? 'm1' },
		courseAnalysis: { enabled: over.course ?? true, model: over.model ?? 'm1' }
	});
	const rows = () => db.select().from(schema.aiInsights).all();
	return { db, schema, insights, settings, userId, fetchMock, enable, rows };
}

describe('textes IA : cours', () => {
	it('génère, stocke puis sert le cache de façon synchrone', async () => {
		const t = await setup();
		t.enable();
		const course = makeCourse();
		const first = t.insights.courseInsight(t.userId, course, TODAY);
		expect(first).toBeInstanceOf(Promise);
		const value = await first;
		expect(value).toEqual({ summary: 'Bien parti', nextStep: 'Étudie le chapitre 3' });
		expect(t.fetchMock).toHaveBeenCalledTimes(1);
		expect(t.rows()).toHaveLength(1);

		const second = t.insights.courseInsight(t.userId, course, TODAY);
		expect(second).not.toBeInstanceOf(Promise);
		expect(second).toEqual(value);
		expect(t.fetchMock).toHaveBeenCalledTimes(1);
	});

	it('garde le clin d’œil valide, dans la réponse comme dans le cache', async () => {
		const aside = 'Le kot peut attendre, ce chapitre non.';
		const t = await setup(async () => chat({ summary: 'Bien parti', nextStep: 'Étudie le chapitre 3', aside }));
		t.enable();
		const course = makeCourse();
		expect(await t.insights.courseInsight(t.userId, course, TODAY)).toEqual({ summary: 'Bien parti', nextStep: 'Étudie le chapitre 3', aside });
		expect(t.insights.courseInsight(t.userId, course, TODAY)).toEqual({ summary: 'Bien parti', nextStep: 'Étudie le chapitre 3', aside });
	});

	it('écarte un clin d’œil invalide sans perdre l’analyse', async () => {
		const t = await setup(async () => chat({ summary: 'Bien parti', nextStep: 'Étudie le chapitre 3', aside: 'Encore 3 chapitres !' }));
		t.enable();
		expect(await t.insights.courseInsight(t.userId, makeCourse(), TODAY)).toEqual({ summary: 'Bien parti', nextStep: 'Étudie le chapitre 3' });
	});

	it('relit une ancienne ligne de cache sans aside', async () => {
		const t = await setup();
		t.enable();
		const course = makeCourse();
		await t.insights.courseInsight(t.userId, course, TODAY);
		t.db.update(t.schema.aiInsights).set({ contentJson: JSON.stringify({ summary: 'Ancien', nextStep: 'Ancien conseil' }) }).run();
		const cached = t.insights.courseInsight(t.userId, course, TODAY);
		expect(cached).not.toBeInstanceOf(Promise);
		expect(cached).toEqual({ summary: 'Ancien', nextStep: 'Ancien conseil' });
		expect(t.fetchMock).toHaveBeenCalledTimes(1);
	});

	it('régénère quand les faits changent', async () => {
		const t = await setup();
		t.enable();
		await t.insights.courseInsight(t.userId, makeCourse(), TODAY);
		expect(t.insights.courseInsight(t.userId, makeCourse(), '2027-01-09')).toBeInstanceOf(Promise);
		expect(t.insights.courseInsight(t.userId, makeCourse(3), TODAY)).toBeInstanceOf(Promise);
	});

	it('régénère quand le modèle change', async () => {
		const t = await setup();
		t.enable();
		const course = makeCourse();
		await t.insights.courseInsight(t.userId, course, TODAY);
		t.enable({ model: 'm2' });
		expect(t.insights.courseInsight(t.userId, course, TODAY)).toBeInstanceOf(Promise);
	});

	it('renvoie null sans appeler fetch si la fonction est désactivée ou non configurée', async () => {
		const t = await setup();
		const course = makeCourse();
		t.enable({ enabled: false });
		expect(t.insights.courseInsight(t.userId, course, TODAY)).toBeNull();
		t.enable({ course: false });
		expect(t.insights.courseInsight(t.userId, course, TODAY)).toBeNull();
		t.enable();
		delete process.env.OLLAMA_URL;
		expect(t.insights.courseInsight(t.userId, course, TODAY)).toBeNull();
		expect(t.fetchMock).not.toHaveBeenCalled();
	});

	it('résout à null et ne stocke rien quand le modèle répond n’importe quoi', async () => {
		const t = await setup(async () => chat('du texte libre'));
		t.enable();
		const result = t.insights.courseInsight(t.userId, makeCourse(), TODAY);
		expect(result).toBeInstanceOf(Promise);
		expect(await result).toBeNull();
		expect(t.rows()).toHaveLength(0);
	});
});

describe('textes IA : session', () => {
	it('associe les refs aux identifiants de cours et ignore les refs inconnues', async () => {
		const t = await setup(async () => chat({
			title: 'Courage', body: 'Tu avances bien.',
			exams: [{ ref: 'E1', line: 'Révise A' }, { ref: 'e2', line: 'Révise B' }, { ref: 'E9', line: 'Fantôme' }]
		}));
		t.enable();
		const session = examSession([
			{ id: 'id-a', name: 'A', credits: 5, examDate: '2027-01-12', examTime: null, examGrade: null, studyPercent: 10, chaptersRemaining: 4 },
			{ id: 'id-b', name: 'B', credits: 5, examDate: '2027-01-20', examTime: null, examGrade: null, studyPercent: 10, chaptersRemaining: 4 }
		], TODAY);
		const value = await t.insights.sessionInsight(t.userId, 'sem-1', session, TODAY);
		expect(value).toEqual({ title: 'Courage', body: 'Tu avances bien.', exams: { 'id-a': 'Révise A', 'id-b': 'Révise B' } });
	});

	it('renvoie null pour une session vide', async () => {
		const t = await setup();
		t.enable();
		expect(t.insights.sessionInsight(t.userId, 'sem-1', examSession([], TODAY), TODAY)).toBeNull();
	});
});

describe('textes IA : nettoyage', () => {
	it('supprime les textes en cascade avec l’utilisateur', async () => {
		const t = await setup();
		t.enable();
		await t.insights.courseInsight(t.userId, makeCourse(), TODAY);
		expect(t.rows()).toHaveLength(1);
		t.db.delete(t.schema.users).where(eq(t.schema.users.id, t.userId)).run();
		expect(t.rows()).toHaveLength(0);
	});

	it('clearInsights renvoie le nombre de lignes supprimées', async () => {
		const t = await setup();
		t.enable();
		await t.insights.courseInsight(t.userId, makeCourse(), TODAY);
		await t.insights.courseInsight(t.userId, { ...makeCourse(), id: 'course-2' }, TODAY);
		expect(t.insights.insightCount()).toBe(2);
		expect(t.insights.clearInsights()).toBe(2);
		expect(t.insights.clearInsights()).toBe(0);
	});
});
