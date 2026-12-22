/**
 * Automatic study planning. Pure functions: `today` is always passed in.
 *
 * The plan targets the "study" axis: everything must be studied before the exam day.
 * In-progress chapters get no partial credit, consistent with the progress rings.
 */

export const PACE_WINDOW_DAYS = 14;

export type PlanStatus = 'empty' | 'done' | 'past' | 'exam_today' | 'on_track' | 'behind' | 'no_pace' | 'undated';

export type ChapterSnapshot = {
	seenStatus: string;
	notesStatus: string;
	studyStatus: string;
	studyCompletedOn: string | null;
};

export type CoursePlanInput = {
	chapters: ChapterSnapshot[];
	expectedChapterCount: number | null;
	examDate: string | null;
	/** Used when the course has no exam date: the first day of the exam session. */
	fallbackExamDate: string;
	/** A grade is known, so an exam without a date has been sat. */
	graded?: boolean;
};

export type CoursePlan = {
	examDate: string;
	examDateIsEstimated: boolean;
	/** Study days left: today included, exam day excluded. Negative once the exam is past. */
	daysLeft: number;
	total: number;
	studied: number;
	remaining: number;
	/** True when more chapters are expected than currently listed. */
	planIncomplete: boolean;
	percentPerDay: number | null;
	chaptersPerDay: number | null;
	/** Chapters studied per day over the last PACE_WINDOW_DAYS days. */
	recentPace: number;
	projectedFinish: string | null;
	status: PlanStatus;
	/** Chapters fully seen in class whose notes are not ready yet. */
	notesBacklog: number;
	/** Chapters fully seen in class that are not studied yet. */
	studyBacklog: number;
};

const DAY_MS = 86_400_000;

function toUtc(date: string): number {
	const [year, month, day] = date.split('-').map(Number);
	return Date.UTC(year, month - 1, day);
}

export function daysBetween(from: string, to: string): number {
	return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

export function addDays(date: string, days: number): string {
	return new Date(toUtc(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export function planCourse(input: CoursePlanInput, today: string): CoursePlan {
	const listed = input.chapters.length;
	const total = Math.max(input.expectedChapterCount ?? 0, listed);
	const studied = input.chapters.filter((chapter) => chapter.studyStatus === 'done').length;
	const remaining = total - studied;
	const examDate = input.examDate ?? input.fallbackExamDate;
	const daysLeft = daysBetween(today, examDate);
	const windowStart = addDays(today, -(PACE_WINDOW_DAYS - 1));
	const recentlyStudied = input.chapters.filter(
		(chapter) => chapter.studyStatus === 'done' && chapter.studyCompletedOn && chapter.studyCompletedOn >= windowStart && chapter.studyCompletedOn <= today
	).length;
	const recentPace = recentlyStudied / PACE_WINDOW_DAYS;
	const seenDone = input.chapters.filter((chapter) => chapter.seenStatus === 'done');

	const projectedFinish = remaining > 0 && recentPace > 0 ? addDays(today, Math.ceil(remaining / recentPace) - 1) : null;

	let status: PlanStatus;
	if (total === 0) status = 'empty';
	else if (remaining === 0) status = 'done';
	// An estimated date that is reached says nothing about the exam itself.
	else if (input.examDate === null && daysLeft <= 0) status = input.graded ? 'past' : 'undated';
	else if (daysLeft < 0) status = 'past';
	else if (daysLeft === 0) status = 'exam_today';
	else if (!projectedFinish) status = 'no_pace';
	else status = projectedFinish < examDate ? 'on_track' : 'behind';

	const active = daysLeft > 0 && remaining > 0;
	return {
		examDate,
		examDateIsEstimated: input.examDate === null,
		daysLeft,
		total,
		studied,
		remaining,
		planIncomplete: total > listed,
		percentPerDay: active ? (remaining / total) * 100 / daysLeft : null,
		chaptersPerDay: active ? remaining / daysLeft : null,
		recentPace,
		projectedFinish,
		status,
		notesBacklog: seenDone.filter((chapter) => chapter.notesStatus !== 'done').length,
		studyBacklog: seenDone.filter((chapter) => chapter.studyStatus !== 'done').length
	};
}

const statusRank: Record<PlanStatus, number> = { exam_today: 0, behind: 1, no_pace: 2, on_track: 3, undated: 4, done: 5, empty: 6, past: 7 };

/** Most urgent first: exam today, then courses needing the highest daily effort. */
export function compareUrgency(a: CoursePlan, b: CoursePlan): number {
	const activeA = a.chaptersPerDay !== null || a.status === 'exam_today';
	const activeB = b.chaptersPerDay !== null || b.status === 'exam_today';
	if (activeA !== activeB) return activeA ? -1 : 1;
	if (a.status === 'exam_today' || b.status === 'exam_today') return statusRank[a.status] - statusRank[b.status];
	if (activeA && activeB) {
		const byLoad = (b.percentPerDay ?? 0) - (a.percentPerDay ?? 0);
		if (Math.abs(byLoad) > 1e-9) return byLoad;
		return a.daysLeft - b.daysLeft;
	}
	return statusRank[a.status] - statusRank[b.status] || a.examDate.localeCompare(b.examDate);
}

/** Total chapters to study today across all active courses. */
export function dailyChapterLoad(plans: CoursePlan[]): number {
	return plans.reduce((sum, plan) => sum + (plan.chaptersPerDay ?? 0), 0);
}
