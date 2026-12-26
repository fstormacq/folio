/**
 * Evaluation of the daily suggestion against a real local model, on fictional blocus days.
 * Skipped by `npm test`. Run:
 * AI_EVAL=ministral-3:3b OLLAMA_URL=http://localhost:11434 npx vitest run tests/eval/daily-plan.test.ts
 * AI_EVAL_RUNS sets the attempts per scenario (default 3). Prints the list shown after `fitSelection`, next to the one of the rules.
 */
import { appendFileSync } from 'node:fs';
import { afterAll, describe, it } from 'vitest';
import { chatJson } from '../../src/lib/server/ai/ollama';
import { dayFacts, dayOutput, dayPrompt } from '../../src/lib/server/ai/day-prompt';
import { dayOptions, fitSelection, selectByRules, type DayCourse } from '../../src/lib/server/domain/daily-plan';
import { addDays, planSemester } from '../../src/lib/server/domain/study-plan';

const MODEL = process.env.AI_EVAL ?? '';
const RUNS = Number(process.env.AI_EVAL_RUNS ?? 3);
const TODAY = '2027-01-04';

type Chapter = { title: string; pages?: number; effort?: number; doneAgo?: number; started?: boolean; notes?: boolean; seen?: boolean };
type Course = { name: string; exam: number | null; chapters: Chapter[] };
const done = (title: string, doneAgo: number, pages = 40): Chapter => ({ title, doneAgo, pages });

const scenarios: { label: string; courses: Course[] }[] = [
	{ label: 'début de blocus, trois examens', courses: [
		{ name: 'Analyse', exam: 9, chapters: [done('Suites', 2), done('Limites', 4), done('Dérivées', 6), { title: 'Intégrales', pages: 45, effort: 1.5 }, { title: 'Séries', pages: 30 }] },
		{ name: 'Chimie', exam: 13, chapters: [done('Atomes', 1), { title: 'Thermochimie', pages: 60 }, { title: 'Équilibres', pages: 40, notes: false }] },
		{ name: 'Droit', exam: 18, chapters: [{ title: 'Sources du droit', pages: 50 }, { title: 'Contrats', pages: 70 }] }] },
	{ label: 'veille d’examen', courses: [
		{ name: 'Physique', exam: 1, chapters: [done('Cinématique', 2), done('Dynamique', 4), done('Énergie', 6)] },
		{ name: 'Biologie', exam: 8, chapters: [{ title: 'La cellule', pages: 40 }, { title: 'Génétique', pages: 55 }] }] },
	{ label: 'jours de révision, matière pas finie', courses: [
		{ name: 'Statistique', exam: 2, chapters: [done('Probabilités', 1), done('Lois usuelles', 3), { title: 'Tests d’hypothèse', pages: 25 }] },
		{ name: 'Économie', exam: 9, chapters: [{ title: 'Offre et demande', pages: 30 }, { title: 'Monopole', pages: 35 }] }] },
	{ label: 'chapitre de 200 pages commencé', courses: [
		{ name: 'Histoire', exam: 10, chapters: [done('Antiquité', 5), done('Moyen Âge', 3), { title: 'Époque moderne', pages: 200, started: true }, { title: 'XIXe siècle', pages: 60 }] },
		{ name: 'Latin', exam: 16, chapters: [{ title: 'Déclinaisons', pages: 20 }] }] },
	{ label: 'premier cours en avance, deuxième en retard', courses: [
		{ name: 'Anglais', exam: 9, chapters: [done('Vocabulary', 1), done('Grammar', 3), { title: 'Essay', pages: 10, effort: 0.5 }] },
		{ name: 'Mécanique', exam: 12, chapters: [{ title: 'Statique', pages: 90, effort: 2 }, { title: 'Fluides', pages: 80, effort: 2 }, { title: 'Vibrations', pages: 70, effort: 1.5 }] }] },
	{ label: 'beaucoup de notes manquantes', courses: [
		{ name: 'Sociologie', exam: 11, chapters: [done('Durkheim', 2), done('Weber', 5), { title: 'Bourdieu', pages: 30, notes: false }, { title: 'Goffman', pages: 25, notes: false }] },
		{ name: 'Psychologie', exam: 15, chapters: [{ title: 'Mémoire', pages: 40, notes: false }, { title: 'Attention', pages: 35, notes: false }] }] },
	{ label: 'tout est étudié', courses: [
		{ name: 'Algèbre', exam: 5, chapters: [done('Matrices', 2), done('Déterminants', 4)] },
		{ name: 'Logique', exam: 10, chapters: [done('Propositions', 1), done('Prédicats', 3)] }] },
	{ label: 'un cours sans date', courses: [
		{ name: 'Géographie', exam: 8, chapters: [done('Climats', 1), done('Reliefs', 3), { title: 'Villes', pages: 40 }] },
		{ name: 'Méthodologie', exam: null, chapters: [{ title: 'Citer ses sources', pages: 15 }] }] },
	{ label: 'petits chapitres sans pages', courses: [
		{ name: 'Philosophie', exam: 7, chapters: [{ title: 'Platon', doneAgo: 1 }, { title: 'Aristote', doneAgo: 2 }, { title: 'Descartes', doneAgo: 2 }, { title: 'Kant' }, { title: 'Hegel' }, { title: 'Nietzsche' }] },
		{ name: 'Espagnol', exam: 12, chapters: [{ title: 'Unidad 1' }, { title: 'Unidad 2' }] }] },
	{ label: 'blocus à peine commencé, rien d’étudié', courses: [
		{ name: 'Comptabilité', exam: 14, chapters: [{ title: 'Bilan', pages: 35 }, { title: 'Compte de résultat', pages: 40 }] },
		{ name: 'Marketing', exam: 17, chapters: [{ title: 'Segmentation', pages: 30, notes: false }] }] }
];

function build(courses: Course[]) {
	const lists = courses.map((course) => course.chapters.map((chapter, position) => ({
		id: `${course.name}-${position}`, title: chapter.title, position, pages: chapter.pages ?? null, effort: chapter.effort ?? 1,
		seenStatus: chapter.seen === false ? 'not_started' : 'done', notesStatus: chapter.notes === false ? 'not_started' : 'done',
		studyStatus: chapter.doneAgo !== undefined ? 'done' : chapter.started ? 'in_progress' : 'not_started',
		studyCompletedOn: chapter.doneAgo === undefined ? null : addDays(TODAY, -chapter.doneAgo)
	})));
	const weights = lists.map((list) => list.map((chapter) => (chapter.pages ?? 1) * chapter.effort));
	const { plans, pace } = planSemester(courses.map((course, index) => ({
		chapters: lists[index], weights: weights[index], expectedChapterCount: null,
		examDate: course.exam === null ? null : addDays(TODAY, course.exam), fallbackExamDate: addDays(TODAY, 7)
	})), TODAY, { start: addDays(TODAY, -7), intensive: true });
	const day: DayCourse[] = courses.map((course, index) => ({ id: course.name, name: course.name, plan: plans[index], chapters: lists[index], weights: Object.fromEntries(lists[index].map((chapter, i) => [chapter.id, weights[index][i]])) }));
	return { options: dayOptions(day, pace), pace };
}

const tally = { total: 0, valid: 0, same: 0, nearest: 0, seconds: 0 };
const log = (line: string) => { console.log(line); if (process.env.AI_EVAL_LOG) appendFileSync(process.env.AI_EVAL_LOG, `${line}\n`); };

describe.skipIf(!MODEL || !process.env.OLLAMA_URL)(`suggestion du jour avec ${MODEL}`, () => {
	for (const scenario of scenarios) {
		it(scenario.label, { timeout: 300_000 }, async () => {
			const { options, pace } = build(scenario.courses);
			const facts = dayFacts(options, pace);
			const label = (ref: string) => facts.tasks.find((task) => task.ref === ref)?.label ?? `?${ref}`;
			const rules = selectByRules(options).map((item) => item.ref);
			log(`\n## ${scenario.label}\n  règles : ${rules.map(label).join(' → ')}`);
			for (let run = 0; run < RUNS; run++) {
				const started = Date.now();
				const output = await chatJson({ model: MODEL, keepAlive: '5m', ...dayPrompt(facts), schema: dayOutput(options) });
				const seconds = (Date.now() - started) / 1000;
				const shown = output ? fitSelection(output.tasks, options).map((item) => item.ref) : [];
				const same = shown.join() === rules.join();
				const nearest = shown.map((ref) => options.candidates.find((item) => item.ref === ref)!).find((item) => item.kind === 'study')?.courseId === options.candidates.find((item) => item.kind === 'study')?.courseId;
				tally.total++; tally.seconds += seconds;
				if (output) tally.valid++;
				if (same) tally.same++;
				if (output && nearest) tally.nearest++;
				log(`  #${run + 1} ${!output ? 'AUCUNE RÉPONSE' : same ? 'comme les règles' : nearest ? 'autre choix' : 'autre choix, PAS L’EXAMEN LE PLUS PROCHE'} ${seconds.toFixed(1)} s : ${shown.map(label).join(' → ')}${output && output.tasks.length !== shown.length ? ` (${output.tasks.length} proposées)` : ''}`);
			}
		});
	}
	afterAll(() => log(`\n=> ${MODEL} : ${tally.valid}/${tally.total} réponses, ${tally.same} identiques aux règles, ${tally.nearest} avec l’examen le plus proche d’abord, ${(tally.seconds / tally.total).toFixed(1)} s en moyenne.`));
});
