import { describe, expect, it } from 'vitest';
import { examSession, type ExamCourse } from '../../src/lib/server/domain/exam-session';
import { planCourse } from '../../src/lib/server/domain/study-plan';
import { courseFacts, inputHash, sessionFacts, sessionPrompt, sessionRefs } from '../../src/lib/server/ai/prompts';
import type { CourseSummary } from '../../src/lib/types';

const TODAY = '2027-01-08';

function course(id: string, overrides: Partial<ExamCourse> = {}): ExamCourse {
	return { id, name: `Cours ${id}`, credits: 5, examDate: null, examTime: null, examGrade: null, studyPercent: null, chaptersRemaining: 0, ...overrides };
}

const fullSession = () => examSession([
	course('ok', { examDate: '2027-01-04', examGrade: 14 }),
	course('ko', { examDate: '2027-01-05', examGrade: 7 }),
	course('u1', { examDate: '2027-01-12', studyPercent: 40.4, chaptersRemaining: 3 }),
	course('u2', { examDate: '2027-01-20' }),
	course('nodate')
], TODAY);

function summary(chapters: Parameters<typeof planCourse>[0]['chapters'], examGrade: number | null = null): CourseSummary {
	const plan = planCourse({ chapters, expectedChapterCount: null, examDate: '2027-01-20', fallbackExamDate: '2027-01-20' }, TODAY);
	const progress = (done: number) => ({ done, inProgress: 0, total: chapters.length, percent: 0 });
	return {
		id: 'c1', name: 'Chimie', universityCode: null, description: null, credits: 6, examDate: '2027-01-20', examTime: null,
		expectedChapterCount: null, examGrade, chapterCount: chapters.length,
		progress: { seen: progress(chapters.length), notes: progress(0), study: progress(0) }, plan
	};
}

describe('prompts IA : faits de session', () => {
	it('numérote les examens à venir E1, E2 dans l’ordre', () => {
		const facts = sessionFacts(fullSession(), TODAY);
		expect(facts.a_venir.map((e) => e.ref)).toEqual(['E1', 'E2']);
		expect(facts.a_venir.map((e) => e.cours)).toEqual(['Cours u1', 'Cours u2']);
		expect(facts.a_venir[0]).toMatchObject({ statut: 'à venir', jours_restants: 4, pourcent_etudie: 40, chapitres_restants: 3 });
	});

	it('place l’examen raté dans passes avec son statut et sa note', () => {
		const facts = sessionFacts(fullSession(), TODAY);
		const failed = facts.passes.find((e) => e.cours === 'Cours ko');
		expect(failed).toMatchObject({ statut: 'raté, à repasser', note_sur_20: 7 });
		expect(facts.passes.find((e) => e.cours === 'Cours ok')).toMatchObject({ statut: 'réussi', note_sur_20: 14 });
		expect(facts.sans_date).toHaveLength(1);
	});

	it('associe les refs aux identifiants de cours', () => {
		const refs = sessionRefs(fullSession());
		expect([...refs.entries()]).toEqual([['E1', 'u1'], ['E2', 'u2']]);
	});

	it('omet les champs optionnels absents', () => {
		const facts = sessionFacts(examSession([course('u', { examDate: '2027-01-12', credits: null })], TODAY), TODAY);
		expect(facts).not.toHaveProperty('moyenne_sur_20');
		expect(facts.a_venir[0]).not.toHaveProperty('credits');
		expect(facts.a_venir[0]).not.toHaveProperty('note_sur_20');
		expect(facts.a_venir[0]).not.toHaveProperty('pourcent_etudie');
		expect(facts.a_venir[0]).not.toHaveProperty('chapitres_restants');
		expect(sessionFacts(fullSession(), TODAY)).toHaveProperty('moyenne_sur_20');
	});
});

describe('prompts IA : inputHash', () => {
	it('est stable pour une entrée identique', () => {
		expect(inputHash('session', 'm1', { a: 1 })).toBe(inputHash('session', 'm1', { a: 1 }));
	});

	it('change avec le modèle, le type ou les faits', () => {
		const base = inputHash('session', 'm1', { a: 1 });
		expect(inputHash('session', 'm2', { a: 1 })).not.toBe(base);
		expect(inputHash('course', 'm1', { a: 1 })).not.toBe(base);
		expect(inputHash('session', 'm1', { a: 2 })).not.toBe(base);
	});
});

describe('prompts IA : budget de tokens', () => {
	it('augmente avec le nombre d’examens à venir', () => {
		const one = sessionPrompt(sessionFacts(examSession([course('a', { examDate: '2027-01-12' })], TODAY), TODAY));
		const two = sessionPrompt(sessionFacts(fullSession(), TODAY));
		expect(two.maxTokens).toBeGreaterThan(one.maxTokens);
	});
});

describe('prompts IA : faits de cours', () => {
	it('contient le libellé de situation et les arriérés quand ils existent', () => {
		const chapters = [
			{ seenStatus: 'done', notesStatus: 'not_started', studyStatus: 'not_started', studyCompletedOn: null },
			{ seenStatus: 'done', notesStatus: 'done', studyStatus: 'not_started', studyCompletedOn: null }
		] as Parameters<typeof planCourse>[0]['chapters'];
		const built = summary(chapters);
		const facts = courseFacts(built, TODAY);
		expect(facts.situation).toEqual(expect.any(String));
		expect(facts.cours).toBe('Chimie');
		expect(facts.chapitres_vus_sans_notes).toBe(built.plan.notesBacklog);
		expect(facts.chapitres_vus_pas_encore_etudies).toBe(built.plan.studyBacklog);
	});

	it('omet les arriérés à 0 et la note absente', () => {
		const chapters = [
			{ seenStatus: 'not_started', notesStatus: 'not_started', studyStatus: 'not_started', studyCompletedOn: null }
		] as Parameters<typeof planCourse>[0]['chapters'];
		const facts = courseFacts(summary(chapters), TODAY);
		expect(facts).not.toHaveProperty('chapitres_vus_sans_notes');
		expect(facts).not.toHaveProperty('chapitres_vus_pas_encore_etudies');
		expect(facts).not.toHaveProperty('note_examen_sur_20');
		expect(courseFacts(summary(chapters, 12), TODAY).note_examen_sur_20).toBe(12);
	});
});

describe('garde-fou de style', () => {
	it('rejette la troisième personne et la mention de l’application', async () => {
		const { courseOutput, sessionOutput } = await import('../../src/lib/server/ai/prompts');
		const ok = { summary: 'Tu as étudié la moitié du cours.', nextStep: 'Étudie un chapitre demain.' };
		expect(courseOutput.safeParse(ok).success).toBe(true);
		expect(courseOutput.safeParse({ ...ok, summary: 'L’étudiant·e est en retard.' }).success).toBe(false);
		expect(courseOutput.safeParse({ ...ok, summary: "L'étudiante avance bien." }).success).toBe(false);
		expect(courseOutput.safeParse({ ...ok, nextStep: 'Ouvre Folio chaque soir.' }).success).toBe(false);
		expect(sessionOutput.safeParse({ title: 'Courage', body: 'Tu y es presque.', exams: [{ ref: 'E1', line: 'Cet étudiant doit réviser.' }] }).success).toBe(false);
	});
});
