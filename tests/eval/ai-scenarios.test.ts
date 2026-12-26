/**
 * Prompt evaluation against a real local model, on fictional data. Skipped by `npm test`.
 * Run: AI_EVAL=qwen3.5:2b-q4_K_M OLLAMA_URL=http://localhost:11434 npx vitest run tests/eval
 * Prints every text and fails on checks a reader would flag (third person, "study" advice on a
 * finished course, "good pace" on a course never started…).
 */
import { describe, expect, it } from 'vitest';
import { chatJson } from '../../src/lib/server/ai/ollama';
import { courseFacts, courseOutput, coursePrompt, sessionFacts, sessionOutput, sessionPrompt, sessionRefs } from '../../src/lib/server/ai/prompts';
import { examSession, type ExamCourse } from '../../src/lib/server/domain/exam-session';
import { addDays, planCourse } from '../../src/lib/server/domain/study-plan';
import type { CourseSummary } from '../../src/lib/types';

const MODEL = process.env.AI_EVAL ?? '';
const RUNS = Number(process.env.AI_EVAL_RUNS ?? 2);
const TODAY = '2027-01-08';

type Study = 'done' | 'in_progress' | 'not_started';
type Spec = { study: Study; doneDaysAgo?: number; seen?: boolean; notes?: boolean };

function courseOf(name: string, examInDays: number, specs: Spec[], examGrade: number | null = null): { course: CourseSummary; titles: { title: string; position: number; studyStatus: Study }[] } {
	const chapters = specs.map((spec) => ({
		seenStatus: spec.seen === false ? 'not_started' : 'done',
		notesStatus: spec.notes === false ? 'not_started' : 'done',
		studyStatus: spec.study,
		studyCompletedOn: spec.study === 'done' ? addDays(TODAY, -(spec.doneDaysAgo ?? 3)) : null
	}));
	const examDate = addDays(TODAY, examInDays);
	const count = (key: 'seenStatus' | 'notesStatus' | 'studyStatus') => chapters.filter((chapter) => chapter[key] === 'done').length;
	const axis = (done: number) => ({ done, inProgress: 0, total: chapters.length, doneWeight: done, totalWeight: chapters.length, percent: Math.round((done / chapters.length) * 100) });
	const course: CourseSummary = {
		id: name, name, universityCode: null, description: null, credits: 5, examDate, examTime: null, expectedChapterCount: null, examGrade,
		chapterCount: chapters.length,
		progress: { seen: axis(count('seenStatus')), notes: axis(count('notesStatus')), study: axis(count('studyStatus')) },
		plan: planCourse({ chapters, expectedChapterCount: null, examDate, fallbackExamDate: examDate }, TODAY)
	};
	const titles = specs.map((spec, index) => ({ title: `${name} — partie ${index + 1}`, position: index, studyStatus: spec.study }));
	return { course, titles };
}

const many = (count: number, spec: Spec): Spec[] => Array.from({ length: count }, () => ({ ...spec }));

const THIRD_PERSON = /\bl['’]\s?étudiant|\bcet(te)? étudiant|\bfolio\b|\bl['’]utilisat/i;
const PACE_PRAISE = /bon rythme|bien avancé|bonne progression|tes progrès|continue (comme ça|sur cette lancée)|garde (ce|le) rythme/i;
const INVENTED = /vacances|congé|jours? de repos|épreuves difficiles/i;
const META_TITLE = /^(encouragement|encourageons|soutien|révision|plan|bilan|réflexion|accélérer)\b/i;
const NEW_STUDY = /(?<!sans )(?<!sans recommencer )(étudie|commence|attaque|entame)[^.]{0,30}(nouveau|prochain|premier|suivant) chapitre/i;

type CourseCase = { label: string; build: () => ReturnType<typeof courseOf>; forbid?: RegExp[]; expect?: RegExp[] };

const courseCases: CourseCase[] = [
	{ label: 'tout étudié, examen dans 6 jours', build: () => courseOf('Analyse', 6, many(8, { study: 'done' })), forbid: [NEW_STUDY], expect: [/révis|relis|relire|exercice|revoi/i] },
	{ label: 'rien étudié, 4 vus en cours', build: () => courseOf('Physique', 20, [...many(4, { study: 'not_started' }), ...many(6, { study: 'not_started', seen: false })]), forbid: [PACE_PRAISE] },
	{ label: 'dans les temps', build: () => courseOf('Chimie', 15, [...many(6, { study: 'done', doneDaysAgo: 2 }), ...many(4, { study: 'not_started' })]) },
	{ label: 'en retard', build: () => courseOf('Biologie', 7, [...many(3, { study: 'done', doneDaysAgo: 5 }), ...many(9, { study: 'not_started' })]), forbid: [PACE_PRAISE] },
	{ label: 'à l’arrêt depuis un mois', build: () => courseOf('Droit', 12, [...many(4, { study: 'done', doneDaysAgo: 30 }), ...many(6, { study: 'not_started' })]), forbid: [PACE_PRAISE] },
	{ label: 'chapitre en cours et notes manquantes', build: () => courseOf('Économie', 10, [...many(3, { study: 'done', doneDaysAgo: 1 }), { study: 'in_progress' }, ...many(4, { study: 'not_started', notes: false })]) },
	{ label: 'examen aujourd’hui', build: () => courseOf('Statistique', 0, [...many(7, { study: 'done' }), ...many(2, { study: 'not_started' })]), forbid: [NEW_STUDY] },
	{ label: 'examen réussi 13/20', build: () => courseOf('Histoire', -3, many(6, { study: 'done' }), 13), forbid: [NEW_STUDY, /révis/i, /professeur/i] },
	{ label: 'examen raté 8/20', build: () => courseOf('Logique', -4, many(6, { study: 'done' }), 8), forbid: [/échec n'est pas grave|ce n['’]est pas grave/i] }
];

const exam = (id: string, examInDays: number, rest: Partial<ExamCourse> = {}): ExamCourse => ({
	id, name: id, credits: 5, examDate: addDays(TODAY, examInDays), examTime: null, examGrade: null, studyPercent: 50, chaptersRemaining: 4, planStatus: 'on_track', ...rest
});

type SessionCase = { label: string; courses: ExamCourse[]; forbid?: RegExp[]; perExam?: Record<string, { forbid?: RegExp[]; expect?: RegExp[] }> };

const sessionCases: SessionCase[] = [
	{
		label: 'avant la session : un cours fini, un pas commencé, un dans les temps',
		courses: [
			exam('Analyse', 3, { studyPercent: 100, chaptersRemaining: 0, planStatus: 'done' }),
			exam('Physique', 7, { studyPercent: 0, chaptersRemaining: 10, planStatus: 'no_pace' }),
			exam('Chimie', 12, { studyPercent: 55, chaptersRemaining: 5, planStatus: 'on_track' })
		],
		perExam: { Analyse: { forbid: [NEW_STUDY], expect: [/révis|relis|relire|exercice|revoi/i] }, Physique: { forbid: [PACE_PRAISE] } }
	},
	{
		label: 'milieu de session : une réussite, un échec, deux à venir',
		courses: [
			exam('Histoire', -6, { examGrade: 14 }),
			exam('Logique', -3, { examGrade: 8 }),
			exam('Biologie', 2, { studyPercent: 30, chaptersRemaining: 8, planStatus: 'behind' }),
			exam('Droit', 6, { studyPercent: 100, chaptersRemaining: 0, planStatus: 'done' })
		],
		perExam: { Biologie: { forbid: [PACE_PRAISE, /déjà étudié/i] }, Droit: { forbid: [NEW_STUDY] } }
	},
	{ label: 'session terminée, tout réussi', courses: [exam('Histoire', -9, { examGrade: 15 }), exam('Logique', -5, { examGrade: 12 })], forbid: [/difficil|échec|raté|à repasser|prochains examens/i] },
	{ label: 'session terminée avec un échec', courses: [exam('Histoire', -9, { examGrade: 15 }), exam('Logique', -5, { examGrade: 7 })], forbid: [/ce n['’]est pas grave/i] },
	{ label: 'résultats attendus', courses: [exam('Histoire', -4), exam('Logique', -2)], forbid: [/étudi|révis|travail/i] }
];

const check = (label: string, value: string, forbid: RegExp[] = [], expectAny: RegExp[] = []) => {
	const problems: string[] = [];
	if (THIRD_PERSON.test(value)) problems.push('3e personne ou application');
	if (INVENTED.test(value)) problems.push('fait inventé');
	for (const pattern of forbid) if (pattern.test(value)) problems.push(`interdit ${pattern}`);
	if (expectAny.length && !expectAny.some((pattern) => pattern.test(value))) problems.push(`attendu ${expectAny.join(' ou ')}`);
	return problems.map((problem) => `${label} : ${problem}`);
};

describe.skipIf(!MODEL || !process.env.OLLAMA_URL)(`évaluation des prompts avec ${MODEL}`, () => {
	for (const testCase of courseCases) {
		it(`cours : ${testCase.label}`, { timeout: 300_000 }, async () => {
			const { course, titles } = testCase.build();
			const facts = courseFacts(course, TODAY, titles);
			const problems: string[] = [];
			for (let run = 0; run < RUNS; run++) {
				const output = await chatJson({ model: MODEL, keepAlive: '5m', ...coursePrompt(facts), schema: courseOutput });
				console.log(`\n[cours] ${testCase.label} #${run + 1}\n  faits: ${facts.constats.join(' | ')}\n  conseil: ${facts.conseil}\n  → ${output ? `${output.summary}\n  → ${output.nextStep}\n  ✦ ${output.aside ?? '(pas de clin d’œil)'}` : 'AUCUNE SORTIE VALIDE'}`);
				if (!output) { problems.push('sortie invalide ou rejetée'); continue; }
				problems.push(...check('summary', output.summary, testCase.forbid), ...check('nextStep', output.nextStep, testCase.forbid, testCase.expect));
				if (output.aside) problems.push(...check('aside', output.aside, testCase.forbid));
			}
			expect(problems).toEqual([]);
		});
	}

	for (const testCase of sessionCases) {
		it(`session : ${testCase.label}`, { timeout: 300_000 }, async () => {
			const session = examSession(testCase.courses, TODAY);
			const facts = sessionFacts(session, TODAY);
			const refs = sessionRefs(session);
			const problems: string[] = [];
			for (let run = 0; run < RUNS; run++) {
				const output = await chatJson({ model: MODEL, keepAlive: '5m', ...sessionPrompt(facts), schema: sessionOutput });
				const lines = output ? output.exams.map((line) => `${refs.get(line.ref.trim().toUpperCase()) ?? `?${line.ref}`} : ${line.line}`) : [];
				console.log(`\n[session] ${testCase.label} #${run + 1}\n  bilan: ${facts.bilan.join(' | ')}\n  message: ${facts.message}\n  → ${output ? `${output.title} — ${output.body}\n  → ${lines.join('\n  → ')}` : 'AUCUNE SORTIE VALIDE'}`);
				if (!output) { problems.push('sortie invalide ou rejetée'); continue; }
				problems.push(...check('title', output.title, testCase.forbid), ...check('body', output.body, testCase.forbid));
				if (META_TITLE.test(output.title)) problems.push(`titre-intitulé : ${output.title}`);
				const covered = new Set(output.exams.map((line) => refs.get(line.ref.trim().toUpperCase())).filter(Boolean));
				if (covered.size !== session.upcoming.length) problems.push(`lignes d’examen : ${covered.size} sur ${session.upcoming.length}`);
				for (const line of output.exams) {
					const id = refs.get(line.ref.trim().toUpperCase());
					const rules = id ? testCase.perExam?.[id] : undefined;
					problems.push(...check(`ligne ${id ?? line.ref}`, line.line, rules?.forbid, rules?.expect));
				}
			}
			expect(problems).toEqual([]);
		});
	}
});
