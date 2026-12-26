import { describe, expect, it } from 'vitest';
import { asOfMorning, dayOptions, fitSelection, selectByRules, type DayChapter, type DayCourse } from '../../src/lib/server/domain/daily-plan';
import { addDays, planSemester } from '../../src/lib/server/domain/study-plan';

const TODAY = '2027-01-04';
type Spec = Partial<DayChapter> & { weight?: number; doneAgo?: number };

/** Courses as [name, days before the exam (null: no date), chapters]. */
function day(specs: [string, number | null, Spec[]][]) {
	const lists = specs.map(([name, , chapters]) => chapters.map((spec, position) => ({
		id: `${name}-${position}`, title: `${name} ${position + 1}`, position, pages: null, effort: 1,
		seenStatus: 'done', notesStatus: 'done', studyStatus: spec.doneAgo === undefined ? 'not_started' : 'done', ...spec,
		studyCompletedOn: spec.doneAgo === undefined ? null : addDays(TODAY, -spec.doneAgo)
	})));
	const { plans, pace } = planSemester(specs.map(([, exam], index) => ({
		chapters: lists[index], weights: lists[index].map((chapter) => chapter.weight ?? 1), expectedChapterCount: null,
		examDate: exam === null ? null : addDays(TODAY, exam), fallbackExamDate: addDays(TODAY, 6)
	})), TODAY, { start: addDays(TODAY, -7), intensive: true });
	const courses: DayCourse[] = specs.map(([name], index) => ({ id: name, name, plan: plans[index], chapters: lists[index], weights: Object.fromEntries(lists[index].map((chapter) => [chapter.id, chapter.weight ?? 1])) }));
	return dayOptions(courses, pace);
}
const daily = (count = 7): Spec[] => Array.from({ length: count }, (_, index) => ({ doneAgo: index + 1 }));
const refsOf = (items: { ref: string }[]) => items.map((item) => item.ref);
const labels = (items: { kind: string; courseId: string; chapter: DayChapter | null }[]) => items.map((item) => `${item.kind} ${item.chapter?.id ?? item.courseId}`);

describe('que faire aujourd’hui', () => {
	it('propose d’abord l’examen le plus proche, le chapitre commencé en tête, le cours sans date en dernier', () => {
		const { candidates } = day([['Z', null, [{}]], ['B', 20, [{}, {}]], ['A', 9, [...daily(), {}, { studyStatus: 'in_progress' }, {}, {}]]]);
		expect(labels(candidates)).toEqual(['study A-8', 'study A-7', 'study A-9', 'study B-0', 'study Z-0']);
		expect(candidates.map((item) => item.ref)).toEqual(['T1', 'T2', 'T3', 'T4', 'T5']);
	});

	it('impose la révision pendant les jours réservés et la veille, en premier', () => {
		const options = day([['A', 2, daily()], ['B', 15, [{}, {}]]]);
		expect(options.candidates[0]).toMatchObject({ kind: 'revise', courseId: 'A', required: true });
		for (const refs of [['T2'], ['T2', 'T1'], ['T1', 'T2']]) expect(refsOf(fitSelection(refs, options))).toEqual(['T1', 'T2']);
		// Examens deux jours de suite : aucun jour réservé pour le second, mais la veille compte.
		expect(day([['A', 0, daily()], ['B', 1, [{}]]]).candidates[0]).toMatchObject({ kind: 'revise', courseId: 'B', required: true });
	});

	it('n’ajoute pas de chapitre après une journée déjà pleine', () => {
		const options = day([['A', 9, [...daily(), { weight: 30 }, {}]], ['B', 15, [{}]]]);
		expect(refsOf(fitSelection(['T1', 'T2'], options))).toEqual(['T1']);
		// Un petit chapitre d'abord laisse la place d'entamer le gros.
		expect(refsOf(fitSelection(['T2', 'T1'], { ...options, budget: 2 }))).toEqual(['T2', 'T1']);
		expect(labels(selectByRules(options))).toEqual(['study A-7']);
	});

	it('ignore les tâches inconnues ou en double et s’arrête à quatre', () => {
		const options = { ...day([['A', 9, [{}, {}, {}]], ['B', 12, [{}]], ['C', 15, [{}]]]), budget: 100 };
		expect(refsOf(fitSelection(['T9', 'T2', 'T2', 'T1'], options))).toEqual(['T2', 'T1']);
		expect(fitSelection(['T1', 'T2', 'T3', 'T4', 'T5'], options)).toHaveLength(4);
	});

	it('complète avec les notes manquantes, et révise quand tout est étudié', () => {
		expect(labels(selectByRules(day([['A', 9, [...daily(), { notesStatus: 'not_started' }]]])))).toEqual(['study A-7', 'notes A-7']);
		expect(labels(selectByRules(day([['A', 9, daily()], ['B', 15, daily()]])))).toEqual(['revise A', 'revise B']);
		expect(day([['A', -2, [{}]], ['V', 5, []]]).candidates).toEqual([]);
	});

	it('choisit toujours une journée qui tient', () => {
		for (const options of [
			day([['A', 1, [{}, {}]], ['B', 2, [{}]], ['C', 3, [{}, {}]], ['D', 4, [{}]]]),
			day([['A', 9, [...daily(), { weight: 0.2 }, { weight: 0.2 }, { weight: 0.2 }]], ['B', 12, [{}]]]),
			day([['A', null, [{}, {}]]])
		]) {
			const refs = refsOf(selectByRules(options));
			expect(refs.length).toBeGreaterThan(0);
			expect(refsOf(fitSelection(refs, options))).toEqual(refs);
		}
	});

	it('revient à l’état du matin', () => {
		const base = { seenStatus: 'done', seenStartedOn: null, seenCompletedOn: '2026-12-01', notesStatus: 'in_progress', notesStartedOn: TODAY, notesCompletedOn: null, studyStatus: 'done', studyStartedOn: '2027-01-02', studyCompletedOn: TODAY };
		expect(asOfMorning(base, TODAY)).toMatchObject({ seenStatus: 'done', notesStatus: 'not_started', notesStartedOn: null, studyStatus: 'in_progress', studyStartedOn: '2027-01-02', studyCompletedOn: null });
		expect(asOfMorning({ ...base, studyStartedOn: TODAY }, TODAY)).toMatchObject({ studyStatus: 'not_started', studyStartedOn: null });
	});
});
