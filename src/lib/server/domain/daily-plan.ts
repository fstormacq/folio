/**
 * "Que faire aujourd'hui". Pure: the courses are already planned (see study-plan.ts).
 *
 * The code lists the tasks that make sense today and the load of the day. The rules choose among
 * them; the local model may propose another choice, which `fitSelection` makes fit the day.
 */
import type { CoursePlan, StudyPace } from './study-plan';

export type DayTaskKind = 'study' | 'notes' | 'revise';

export type DayChapter = {
	id: string;
	title: string;
	position: number;
	pages: number | null;
	effort: number;
	seenStatus: string;
	notesStatus: string;
	studyStatus: string;
};

export type DayCourse = { id: string; name: string; plan: CoursePlan; chapters: DayChapter[]; weights: Record<string, number> };

export type DayCandidate = {
	/** Short reference (T1, T2…) used with the model. */
	ref: string;
	kind: DayTaskKind;
	courseId: string;
	courseName: string;
	chapter: DayChapter | null;
	/** Work it represents, in the unit of the pace. */
	weight: number;
	/** Has to be in the selection: the exam is tomorrow or its revision days have started. */
	required: boolean;
	plan: CoursePlan;
};

export type DayOptions = { candidates: DayCandidate[]; /** Weight that fits in the day. */ budget: number };

export const MAX_TASKS = 4;
const MAX_CANDIDATES = 8;
const NEAREST_CHAPTERS = 3;
/** Writing notes takes less time than studying the chapter. */
const NOTES_SHARE = 0.3;
/** A bad week should not ask for an impossible day. */
const MAX_STRETCH = 1.5;

type Axis = 'seen' | 'notes' | 'study';
type AxisState = Record<`${Axis}Status`, string> & Record<`${Axis}StartedOn` | `${Axis}CompletedOn`, string | null>;

/** The chapter as it was this morning, so that the list does not move while it is being done. */
export function asOfMorning<T extends AxisState>(chapter: T, today: string): T {
	const copy: AxisState = { ...chapter };
	for (const axis of ['seen', 'notes', 'study'] as const) {
		const startedBefore = copy[`${axis}StartedOn`] !== null && copy[`${axis}StartedOn`]! < today;
		const finishedToday = copy[`${axis}Status`] === 'done' && copy[`${axis}CompletedOn`] === today;
		const startedToday = copy[`${axis}Status`] === 'in_progress' && copy[`${axis}StartedOn`] === today;
		if (!finishedToday && !startedToday) continue;
		copy[`${axis}Status`] = startedBefore ? 'in_progress' : 'not_started';
		copy[`${axis}CompletedOn`] = null;
		if (!startedBefore) copy[`${axis}StartedOn`] = null;
	}
	return copy as T;
}

function dayBudget(pace: StudyPace): number {
	if (!pace.perDay) return pace.neededPerDay;
	return Math.min(Math.max(pace.neededPerDay, pace.perDay), pace.perDay * MAX_STRETCH);
}

const order = (a: DayChapter, b: DayChapter) => Number(b.studyStatus === 'in_progress') - Number(a.studyStatus === 'in_progress') || a.position - b.position;

/** Tasks that make sense today, most useful first: nearest exam first, courses without a date last. */
export function dayOptions(courses: DayCourse[], pace: StudyPace): DayOptions {
	const budget = dayBudget(pace);
	const active = courses.filter(({ plan }) => plan.total > 0 && plan.daysLeft > 0)
		.sort((a, b) => Number(a.plan.examDateIsEstimated) - Number(b.plan.examDateIsEstimated) || a.plan.examDate.localeCompare(b.plan.examDate));
	const make = (course: DayCourse, kind: DayTaskKind, chapter: DayChapter | null, weight: number, required = false): Omit<DayCandidate, 'ref'> =>
		({ kind, courseId: course.id, courseName: course.name, chapter, weight, required, plan: course.plan });

	const revisions = active.filter(({ plan }) => !plan.examDateIsEstimated && (plan.revisionTime || plan.daysLeft === 1))
		.map((course) => make(course, 'revise', null, budget / 2, true));
	const toStudy = active.filter(({ plan }) => plan.remaining > 0);
	const study = toStudy.flatMap((course, index) => course.chapters.filter((chapter) => chapter.studyStatus !== 'done').sort(order)
		.slice(0, index === 0 ? NEAREST_CHAPTERS : 1).map((chapter) => make(course, 'study', chapter, course.weights[chapter.id] ?? 1)));
	const notes = toStudy.flatMap((course) => {
		const chapter = course.chapters.filter((item) => item.seenStatus === 'done' && item.notesStatus !== 'done' && item.studyStatus !== 'done').sort((a, b) => a.position - b.position)[0];
		return chapter ? [make(course, 'notes', chapter, (course.weights[chapter.id] ?? 1) * NOTES_SHARE)] : [];
	}).slice(0, 2);
	const required = new Set(revisions.map((item) => item.courseId));
	const refresh = active.filter((course) => course.plan.remaining === 0 && !course.plan.examDateIsEstimated && !required.has(course.id))
		.slice(0, 2).map((course) => make(course, 'revise', null, budget / 2));

	const room = MAX_CANDIDATES - revisions.length - notes.length - refresh.length;
	const candidates = [...revisions, ...study.slice(0, Math.max(1, room)), ...notes, ...refresh].slice(0, MAX_CANDIDATES);
	return { candidates: candidates.map((candidate, index) => ({ ...candidate, ref: `T${index + 1}` })), budget };
}

/**
 * Turns the choice of the model into a day that holds: required revisions first, no chapter added
 * to a full day. Small models order well but always want to do too much.
 */
export function fitSelection(refs: string[], { candidates, budget }: DayOptions): DayCandidate[] {
	const chosen = [...new Set(refs)].flatMap((ref) => candidates.find((item) => item.ref === ref && !item.required) ?? []);
	const picked: DayCandidate[] = [];
	let load = 0;
	for (const item of [...candidates.filter((candidate) => candidate.required), ...chosen]) {
		if (picked.length >= MAX_TASKS || (item.kind === 'study' && load > 0 && load >= budget)) continue;
		picked.push(item);
		load += item.weight;
	}
	return picked;
}

/** The selection of the rules: required revisions, chapters until the day is full, then some notes. */
export function selectByRules(options: DayOptions): DayCandidate[] {
	const { candidates, budget } = options;
	const picked = candidates.filter((item) => item.required).slice(0, MAX_TASKS);
	let load = picked.reduce((total, item) => total + item.weight, 0);
	for (const item of candidates) {
		if (item.kind !== 'study' || picked.length >= MAX_TASKS || (load > 0 && load >= budget)) continue;
		picked.push(item);
		load += item.weight;
	}
	const notes = candidates.find((item) => item.kind === 'notes');
	if (notes && picked.length < MAX_TASKS) picked.push(notes);
	for (const item of candidates) if (item.kind === 'revise' && !picked.includes(item) && picked.length < 2) picked.push(item);
	return picked;
}
