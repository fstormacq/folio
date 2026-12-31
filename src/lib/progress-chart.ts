// Cumulative progress of a course over the semester, for the chart of its page. Pure.
import type { Axis, Chapter } from './types';

export const chartAxes: readonly Axis[] = ['seen', 'notes', 'study'];

export type ChartChapter = Pick<Chapter, 'id' | `${Axis}Status` | `${Axis}CompletedOn`>;

/** Share of the course finished on each axis (0 to 1), from `date` until the next step. */
export type ProgressStep = { date: string } & Record<Axis, number>;

/**
 * One step at the start of the semester, one per day when something was finished, one today.
 * Only a `done` axis counts, whatever its dates, like the rings: the last step has their values.
 * `total` is the weight of the course, chapters expected but not listed included.
 */
export function progressSteps(
	chapters: ChartChapter[],
	weights: Record<string, number>,
	total: number,
	{ start, examDate, today }: { start: string; examDate: string; today: string }
): ProgressStep[] {
	const last = today < examDate ? today : examDate;
	const end = last < start ? start : last;
	const finished = chapters.flatMap((chapter) => chartAxes.flatMap((axis) => {
		const date = chapter[`${axis}CompletedOn`];
		if (chapter[`${axis}Status`] !== 'done' || !date || date > today) return [];
		// What was finished before the semester is there from the first day.
		return [{ axis, date: date < start ? start : date > end ? end : date, weight: weights[chapter.id] ?? 1 }];
	}));
	const dates = [...new Set([start, ...finished.map(({ date }) => date), end])].sort();
	const share = (axis: Axis, date: string) =>
		total ? finished.reduce((sum, item) => sum + (item.axis === axis && item.date <= date ? item.weight : 0), 0) / total : 0;
	return dates.map((date) => ({ date, seen: share('seen', date), notes: share('notes', date), study: share('study', date) }));
}
