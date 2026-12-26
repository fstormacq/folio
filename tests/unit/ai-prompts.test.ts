import { describe, expect, it } from 'vitest';
import { examSession, type ExamCourse } from '../../src/lib/server/domain/exam-session';
import { planCourse } from '../../src/lib/server/domain/study-plan';
import { courseFacts, coursePrompt, inputHash, sessionFacts, sessionPrompt, sessionRefs } from '../../src/lib/server/ai/prompts';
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

function summary(chapters: Parameters<typeof planCourse>[0]['chapters'], examGrade: number | null = null, today = TODAY): CourseSummary {
	const plan = planCourse({ chapters, expectedChapterCount: null, examDate: '2027-01-20', fallbackExamDate: '2027-01-20' }, today);
	const progress = (done: number) => ({ done, inProgress: 0, total: chapters.length, doneWeight: done, totalWeight: chapters.length, percent: 0 });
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
		expect(facts.a_venir[0].constats.join(' ')).toContain('40 % de la matière étudiée, 3 chapitres encore à étudier');
	});

	it('met les réussites, les échecs et leurs notes dans le bilan', () => {
		const bilan = sessionFacts(fullSession(), TODAY).bilan.join(' ');
		expect(bilan).toContain('Examens réussis : Cours ok (14/20)');
		expect(bilan).toContain('Examens à repasser : Cours ko (7/20)');
		expect(bilan).toContain('Date pas encore fixée pour : Cours nodate');
		expect(bilan).toContain('Moyenne actuelle');
	});

	it('fixe le message principal selon l’état de la session', () => {
		expect(sessionFacts(fullSession(), TODAY).message).toMatch(/^Tu as déjà réussi Cours ok\. Cours ko se repassera : ce n’est qu’une étape\. Prochain objectif : Cours u1 dans 4 jours/);
		const done = examSession([course('a', { examDate: '2027-01-02', examGrade: 15 }), course('b', { examDate: '2027-01-04', examGrade: 12 })], TODAY);
		expect(sessionFacts(done, TODAY).message).toContain('tu as tout réussi');
		expect(sessionFacts(done, TODAY).bilan).toContain('Aucun examen raté jusqu’ici.');
		const waiting = examSession([course('a', { examDate: '2027-01-02' })], TODAY);
		expect(sessionFacts(waiting, TODAY).message).toBe('Tes examens sont passés : souffle un peu en attendant tes résultats.');
	});

	it('compte comme à repasser un examen raté replanifié en seconde session', () => {
		const facts = sessionFacts(examSession([course('ko', { examDate: '2027-01-20', examGrade: 7 })], TODAY), TODAY);
		expect(facts.bilan).toContain('Examens à repasser : Cours ko (7/20).');
		expect(facts.bilan.join(' ')).not.toContain('Aucun examen passé');
		expect(facts.message).not.toContain('commence bientôt');
	});

	it('associe les refs aux identifiants de cours', () => {
		const refs = sessionRefs(fullSession());
		expect([...refs.entries()]).toEqual([['E1', 'u1'], ['E2', 'u2']]);
	});

	it('ne parle pas de moyenne sans note, et signale une session pas commencée', () => {
		const bilan = sessionFacts(examSession([course('u', { examDate: '2027-01-12', credits: null })], TODAY), TODAY).bilan.join(' ');
		expect(bilan).not.toContain('Moyenne');
		expect(bilan).toContain('la session n’a pas encore commencé');
	});

	it('demande de réviser, pas d’étudier, un cours entièrement étudié', () => {
		const facts = sessionFacts(examSession([course('fini', { examDate: '2027-01-12', studyPercent: 100, chaptersRemaining: 0, planStatus: 'done' })], TODAY), TODAY);
		expect(facts.a_venir[0].constats).toContain('Toute la matière est déjà étudiée.');
		expect(facts.a_venir[0].conseil).toMatch(/^Tout est étudié : consacre ce temps aux révisions/);
	});

	it('ne parle pas de rythme pour un cours dont l’étude n’a pas commencé', () => {
		const facts = sessionFacts(examSession([course('zero', { examDate: '2027-01-12', studyPercent: 0, chaptersRemaining: 6, planStatus: 'no_pace' })], TODAY), TODAY);
		expect(facts.a_venir[0].constats.join(' ')).toContain('Étude pas encore commencée');
		expect(facts.a_venir[0].conseil).not.toMatch(/rythme/);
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
	type Snap = Parameters<typeof planCourse>[0]['chapters'][number];
	const ch = (study: 'done' | 'in_progress' | 'not_started', completedOn: string | null = null, seen = 'done', notes = 'done'): Snap =>
		({ seenStatus: seen, notesStatus: notes, studyStatus: study, studyCompletedOn: study === 'done' ? completedOn ?? '2027-01-05' : null });
	const titled = (statuses: Snap[]) => statuses.map((c, index) => ({ title: `Chapitre ${index + 1}`, position: index, studyStatus: c.studyStatus as 'done' | 'in_progress' | 'not_started' }));

	it('demande de réviser quand tous les chapitres sont étudiés', () => {
		const chapters = [ch('done'), ch('done'), ch('done')];
		const facts = courseFacts(summary(chapters), TODAY, titled(chapters));
		expect(facts.constats).toContain('Les 3 chapitres sont tous déjà étudiés.');
		expect(facts.conseil).toMatch(/^Tout est étudié : passe aux révisions/);
		expect(facts.conseil).not.toContain('Chapitre');
	});

	it('ne parle pas de rythme quand rien n’est étudié et cite le premier chapitre', () => {
		const chapters = [ch('not_started'), ch('not_started')];
		const facts = courseFacts(summary(chapters), TODAY, titled(chapters));
		expect(facts.constats[1]).toBe('Aucun chapitre n’est encore étudié (0 sur 2).');
		expect(facts.constats.join(' ')).not.toMatch(/derniers jours/);
		expect(facts.conseil).not.toMatch(/rythme/);
		expect(facts.conseil).toContain('Ton prochain chapitre : « Chapitre 1 »');
	});

	it('préfère le chapitre déjà commencé comme prochaine étape', () => {
		const chapters = [ch('done'), ch('not_started'), ch('in_progress')];
		const facts = courseFacts(summary(chapters), TODAY, titled(chapters));
		expect(facts.conseil).toContain('« Chapitre 3 », que tu as déjà commencé');
	});

	it('signale l’absence d’étude récente au lieu d’un bon rythme', () => {
		const chapters = [ch('done', '2026-11-01'), ch('not_started'), ch('not_started')];
		const facts = courseFacts(summary(chapters), TODAY);
		expect(facts.constats).toContain('Aucun chapitre de ce cours étudié ces 7 derniers jours.');
		expect(facts.conseil).toMatch(/^Aujourd’hui, étudie un chapitre/);
	});

	it('mentionne les notes manquantes', () => {
		const chapters = [ch('done'), ch('not_started', null, 'done', 'not_started')];
		expect(courseFacts(summary(chapters), TODAY).constats.join(' ')).toContain('1 chapitre vu en cours n’a pas encore de notes prêtes.');
	});

	it('félicite après un examen réussi sans proposer d’étudier', () => {
		const chapters = [ch('done')];
		const facts = courseFacts(summary(chapters, 12, '2027-01-25'), '2027-01-25');
		expect(facts.constats).toContain('Résultat : 12/20, l’examen est réussi.');
		expect(facts.conseil).toMatch(/^Bravo/);
	});
});

describe('prompts IA : cours sans date d’examen, session commencée', () => {
	type Snap = Parameters<typeof planCourse>[0]['chapters'][number];
	const ch = (studyStatus: 'done' | 'not_started', completedOn = '2027-01-05'): Snap =>
		({ seenStatus: 'done', notesStatus: 'done', studyStatus, studyCompletedOn: studyStatus === 'done' ? completedOn : null });
	// The estimated date (session start) is today or already behind: it must not be read as the exam date.
	const undated = (chapters: Snap[], start: string, examGrade: number | null = null): CourseSummary => ({
		...summary(chapters, examGrade),
		examDate: null,
		plan: planCourse({ chapters, expectedChapterCount: null, examDate: null, fallbackExamDate: start, graded: examGrade !== null }, TODAY)
	});
	const starts = [TODAY, '2027-01-04'];
	const claims = /passé|aujourd’hui est|L’examen est|avant l’examen|après l’examen|résultat/i;

	it.each(starts)('n’annonce ni examen passé ni examen du jour quand rien n’est étudié (%s)', (start) => {
		const facts = courseFacts(undated([ch('not_started'), ch('not_started')], start), TODAY);
		expect(facts.constats[0]).toBe('La date de l’examen n’est pas encore fixée.');
		expect(facts.constats[1]).toBe('Aucun chapitre n’est encore étudié (0 sur 2).');
		expect(facts.constats.join(' ')).not.toMatch(claims);
		expect(facts.conseil).toMatch(/^Commence l’étude/);
	});

	it.each(starts)('donne les chapitres étudiés récemment sans parler d’échéance (%s)', (start) => {
		const facts = courseFacts(undated([ch('done'), ch('not_started')], start), TODAY);
		expect(facts.constats[0]).toBe('La date de l’examen n’est pas encore fixée.');
		expect(facts.constats).toContain('1 chapitre étudié ces 7 derniers jours.');
		expect(facts.constats.join(' ')).not.toMatch(claims);
		expect(facts.conseil).toBe('Garde ce rythme et fixe la date de ton examen pour planifier la suite.');
	});

	it.each(starts)('propose de réviser quand tout est étudié (%s)', (start) => {
		const facts = courseFacts(undated([ch('done'), ch('done')], start), TODAY);
		expect(facts.constats).toEqual(['La date de l’examen n’est pas encore fixée.', 'Les 2 chapitres sont tous déjà étudiés.']);
		expect(facts.conseil).toMatch(/^Tout est étudié/);
	});

	it.each(starts)('donne toujours le résultat d’un cours noté (%s)', (start) => {
		for (const chapters of [[ch('done'), ch('not_started')], [ch('done')]]) {
			const facts = courseFacts(undated(chapters, start, 12), TODAY);
			expect(facts.constats).toContain('Résultat : 12/20, l’examen est réussi.');
			expect(facts.conseil).toMatch(/^Bravo/);
		}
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
		expect(courseOutput.safeParse({ ...ok, summary: 'Vous avez tout étudié.' }).success).toBe(false);
		expect(sessionOutput.safeParse({ title: 'Courage', body: 'Tu y es presque.', exams: [{ ref: 'E1', line: 'Cet étudiant doit réviser.' }] }).success).toBe(false);
	});
});

describe('clin d’œil du cours (aside)', () => {
	const ok = { summary: 'Tu as étudié la moitié du cours.', nextStep: 'Étudie un chapitre demain.' };
	const parse = async (aside?: unknown) => {
		const { courseOutput } = await import('../../src/lib/server/ai/prompts');
		return courseOutput.safeParse(aside === undefined ? ok : { ...ok, aside });
	};

	it('garde un clin d’œil valide', async () => {
		const result = await parse('Le kot peut attendre, ce chapitre non.');
		expect(result.success && result.data.aside).toBe('Le kot peut attendre, ce chapitre non.');
	});

	it('accepte l’absence de clin d’œil', async () => {
		const result = await parse();
		expect(result.success && result.data).toEqual(ok);
	});

	it.each([
		['vouvoiement', 'Vous pouvez souffler un peu.'],
		['mention de Folio', 'Folio croit en toi.'],
		['chiffre', 'Encore 3 chapitres et c’est la fête.'],
		['trop long', 'a'.repeat(141)],
		['vide', '']
	])('écarte le clin d’œil invalide (%s) sans faire échouer le reste', async (_label, aside) => {
		const result = await parse(aside);
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.aside).toBeUndefined();
			expect(result.data.summary).toBe(ok.summary);
			expect(result.data.nextStep).toBe(ok.nextStep);
		}
	});

	it('le prompt du cours demande un aside et garde ses autres consignes', () => {
		const prompt = coursePrompt(courseFacts(summary([{ seenStatus: 'done', notesStatus: 'done', studyStatus: 'done', studyCompletedOn: '2027-01-05' }] as Parameters<typeof planCourse>[0]['chapters']), TODAY));
		expect(prompt.prompt).toContain('"aside"');
		expect(prompt.prompt).toContain('"summary"');
		expect(prompt.prompt).toContain('"nextStep"');
		expect(prompt.maxTokens).toBe(360);
	});
});
