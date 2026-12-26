/**
 * Automatic study planning. Pure functions: `today` is always passed in.
 *
 * The plan targets the "study" axis. Work is counted in weight (pages × effort). The pace is
 * measured over all the courses of the semester, because during the blocus they are studied one
 * after the other: a course left aside for a week is not a course at a standstill. The remaining
 * work is then laid out day by day, nearest exam first, to see what is finished in time.
 * In-progress chapters get no partial credit, consistent with the progress rings.
 */

/** The pace is the average of the last working days, at most this many. */
export const PACE_DAYS = 7;
/** Below this, the period has just started: no verdict yet. */
export const MIN_PACE_DAYS = 3;
/** A chapter opened long before it was finished was not studied all that time. */
const MAX_SPREAD_DAYS = 7;
const TREND_DAYS = 3;
const TREND_MIN_DAYS = 5;
const TREND_THRESHOLD = 0.2;
const AHEAD_MIN_DAYS = 2;
const AHEAD_SHARE = 0.2;
const HORIZON_DAYS = 400;
const EPSILON = 1e-6;

export type PlanStatus = 'empty' | 'done' | 'past' | 'exam_today' | 'ahead' | 'on_track' | 'behind' | 'watch' | 'measuring' | 'no_pace' | 'undated';
export type PaceTrend = 'up' | 'stable' | 'down';

export type ChapterSnapshot = {
	seenStatus: string;
	notesStatus: string;
	studyStatus: string;
	studyStartedOn?: string | null;
	studyCompletedOn: string | null;
};

export type CoursePlanInput = {
	chapters: ChapterSnapshot[];
	/** Weight of each chapter, in the same order. Every chapter weighs 1 when absent. */
	weights?: number[];
	/** Weight of a chapter that is expected but not listed yet. */
	unlistedWeight?: number;
	expectedChapterCount: number | null;
	examDate: string | null;
	/** Used when the course has no exam date: the first day of the exam session. */
	fallbackExamDate: string;
	/** A grade is known, so an exam without a date has been sat. */
	graded?: boolean;
};

export type StudyPeriod = {
	/** First day whose pace is comparable with today's (start of the blocus, for example). */
	start: string;
	/** Blocus or exam session: a pace that is too slow is a real delay, not something to watch. */
	intensive: boolean;
};

export type CoursePlan = {
	examDate: string;
	examDateIsEstimated: boolean;
	/** Study days left: today included, exam day excluded. Negative once the exam is past. */
	daysLeft: number;
	total: number;
	studied: number;
	remaining: number;
	remainingWeight: number;
	/** True when more chapters are expected than currently listed. */
	planIncomplete: boolean;
	/** Days kept for revision just before the exam. */
	revisionDays: number;
	/** First day that is no longer for new chapters: start of the revision, or the exam. */
	studyDeadline: string;
	/** Today is one of the revision days of this course. */
	revisionTime: boolean;
	percentPerDay: number | null;
	chaptersPerDay: number | null;
	/** Chapters of this course studied over the last PACE_DAYS days. */
	recentlyStudied: number;
	projectedFinish: string | null;
	/** Working days between the projected finish and the deadline; negative when late. */
	marginDays: number | null;
	status: PlanStatus;
	/** Chapters fully seen in class whose notes are not ready yet. */
	notesBacklog: number;
	/** Chapters fully seen in class that are not studied yet. */
	studyBacklog: number;
};

export type StudyPace = {
	/** Weight studied per working day, null while it is being measured. */
	perDay: number | null;
	/** Working days measured, at most PACE_DAYS. */
	days: number;
	trend: PaceTrend | null;
	/** Weight per day needed to finish every course before its revision days. */
	neededPerDay: number;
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

const later = (a: string, b: string) => (a > b ? a : b);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** 2 days when the previous exam leaves time for it, 1 when it is close, none when they follow each other. */
export function revisionDaysAfter(previousExam: string | null, examDate: string): number {
	if (previousExam === null) return 2;
	const gap = daysBetween(previousExam, examDate);
	return gap >= 5 ? 2 : gap >= 2 ? 1 : 0;
}

/** Weight studied per day. A chapter counts once finished, spread from its first to its last day. */
function workByDay(inputs: CoursePlanInput[], today: string): Map<string, number> {
	const work = new Map<string, number>();
	for (const input of inputs) {
		input.chapters.forEach((chapter, index) => {
			const end = chapter.studyCompletedOn;
			if (chapter.studyStatus !== 'done' || !end || end > today) return;
			const start = later(chapter.studyStartedOn && chapter.studyStartedOn <= end ? chapter.studyStartedOn : end, addDays(end, 1 - MAX_SPREAD_DAYS));
			const days = daysBetween(start, end) + 1;
			for (let offset = 0; offset < days; offset++) {
				const date = addDays(start, offset);
				work.set(date, (work.get(date) ?? 0) + (input.weights?.[index] ?? 1) / days);
			}
		});
	}
	return work;
}

/** Work of the last working days, most recent first. Days without study by design (exam, revision) don't count. */
function recentWork(work: Map<string, number>, offDays: Set<string>, finishedToday: boolean, start: string, today: string): number[] {
	const days: number[] = [];
	// Today is not over: it counts only once a chapter is finished.
	for (let date = finishedToday ? today : addDays(today, -1); date >= start && days.length < PACE_DAYS; date = addDays(date, -1)) {
		const done = work.get(date) ?? 0;
		if (done > 0 || !offDays.has(date)) days.push(done);
	}
	return days;
}

function trendOf(recent: number[]): PaceTrend | null {
	if (recent.length < TREND_MIN_DAYS) return null;
	const average = sum(recent) / recent.length;
	if (average === 0) return null;
	const ratio = sum(recent.slice(0, TREND_DAYS)) / TREND_DAYS / average;
	return ratio >= 1 + TREND_THRESHOLD ? 'up' : ratio <= 1 - TREND_THRESHOLD ? 'down' : 'stable';
}

/** Plans every course of a semester together. The plans are in the order of the inputs. */
export function planSemester(inputs: CoursePlanInput[], today: string, period: StudyPeriod): { plans: CoursePlan[]; pace: StudyPace } {
	const examDates = [...new Set(inputs.flatMap((input) => (input.examDate ? [input.examDate] : [])))].sort();
	const weekStart = addDays(today, 1 - PACE_DAYS);

	const courses = inputs.map((input) => {
		const listed = input.chapters.length;
		const total = Math.max(input.expectedChapterCount ?? 0, listed);
		const weights = input.chapters.map((_, index) => input.weights?.[index] ?? 1);
		const studied = input.chapters.filter((chapter) => chapter.studyStatus === 'done').length;
		const totalWeight = sum(weights) + (total - listed) * (input.unlistedWeight ?? 1);
		const remainingWeight = totalWeight - sum(weights.filter((_, index) => input.chapters[index].studyStatus === 'done'));
		const examDate = input.examDate ?? input.fallbackExamDate;
		// An estimated date says nothing about the timetable: no revision days are placed before it.
		const revisionDays = input.examDate ? revisionDaysAfter(examDates.filter((date) => date < examDate).at(-1) ?? null, examDate) : 0;
		return { input, listed, total, studied, remaining: total - studied, totalWeight, remainingWeight, examDate, revisionDays, studyDeadline: addDays(examDate, -revisionDays), daysLeft: daysBetween(today, examDate) };
	});

	const offDays = new Set<string>(examDates);
	for (const course of courses) for (let day = course.studyDeadline; day < course.examDate; day = addDays(day, 1)) offDays.add(day);

	const work = workByDay(inputs, today);
	const finishedToday = inputs.some((input) => input.chapters.some((chapter) => chapter.studyStatus === 'done' && chapter.studyCompletedOn === today));
	const recent = recentWork(work, offDays, finishedToday, period.start, today);
	const measured = recent.length >= MIN_PACE_DAYS;
	const perDay = measured ? sum(recent) / recent.length : null;

	// Nearest exam first; courses without a date come after every dated one.
	const queue = courses.filter((course) => course.remaining > 0 && course.daysLeft > 0)
		.sort((a, b) => Number(a.input.examDate === null) - Number(b.input.examDate === null) || a.examDate.localeCompare(b.examDate));
	// The work finished today is already counted in the pace: the rest starts tomorrow.
	const firstDay = finishedToday ? addDays(today, 1) : today;
	const workingDays = (from: string, until: string) => {
		let count = 0;
		for (let date = from; date < until; date = addDays(date, 1)) if (!offDays.has(date)) count++;
		return count;
	};

	// Without a date, a course can wait until the last dated one: it must not inflate the daily effort.
	const lastDeadline = queue.reduce((date, course) => (course.input.examDate ? later(date, course.studyDeadline) : date), '');
	let neededPerDay = 0;
	let cumulated = 0;
	for (const course of queue) {
		cumulated += course.remainingWeight;
		neededPerDay = Math.max(neededPerDay, cumulated / Math.max(1, workingDays(today, course.input.examDate ? course.studyDeadline : later(course.studyDeadline, lastDeadline))));
	}

	const finishes = perDay ? layOut(queue, perDay, firstDay, offDays) : new Map<(typeof queue)[number], string>();

	const plans = courses.map((course): CoursePlan => {
		const { input, total, listed, studied, remaining, remainingWeight, totalWeight, examDate, daysLeft, studyDeadline, revisionDays } = course;
		const projectedFinish = finishes.get(course) ?? null;
		const marginDays = projectedFinish === null ? null
			: projectedFinish < studyDeadline ? workingDays(addDays(projectedFinish, 1), studyDeadline) : -Math.max(1, daysBetween(studyDeadline, projectedFinish) + 1);
		const studyDaysLeft = Math.max(1, workingDays(today, studyDeadline));

		let status: PlanStatus;
		if (total === 0) status = 'empty';
		else if (remaining === 0) status = 'done';
		// An estimated date that is reached says nothing about the exam itself.
		else if (input.examDate === null && daysLeft <= 0) status = input.graded ? 'past' : 'undated';
		else if (daysLeft < 0) status = 'past';
		else if (daysLeft === 0) status = 'exam_today';
		else if (!measured) status = 'measuring';
		else if (!perDay) status = 'no_pace';
		else if (marginDays === null || marginDays < 0) status = period.intensive && input.examDate ? 'behind' : 'watch';
		else status = marginDays >= Math.max(AHEAD_MIN_DAYS, AHEAD_SHARE * studyDaysLeft) ? 'ahead' : 'on_track';

		const active = daysLeft > 0 && remaining > 0;
		const seenDone = input.chapters.filter((chapter) => chapter.seenStatus === 'done');
		return {
			examDate,
			examDateIsEstimated: input.examDate === null,
			daysLeft,
			total,
			studied,
			remaining,
			remainingWeight,
			planIncomplete: total > listed,
			revisionDays,
			studyDeadline,
			revisionTime: today >= studyDeadline && today < examDate,
			percentPerDay: active ? (remainingWeight / totalWeight) * 100 / studyDaysLeft : null,
			chaptersPerDay: active ? remaining / studyDaysLeft : null,
			recentlyStudied: input.chapters.filter((chapter) => chapter.studyStatus === 'done' && chapter.studyCompletedOn && chapter.studyCompletedOn >= weekStart && chapter.studyCompletedOn <= today).length,
			projectedFinish,
			marginDays,
			status,
			notesBacklog: seenDone.filter((chapter) => chapter.notesStatus !== 'done').length,
			studyBacklog: seenDone.filter((chapter) => chapter.studyStatus !== 'done').length
		};
	});

	return { plans, pace: { perDay, days: recent.length, trend: trendOf(recent), neededPerDay } };
}

/**
 * Spends `perDay` each working day on the nearest exam that is not over, and returns the day each
 * course is finished. What is left at the exam is dropped, so that it does not delay the next
 * courses; its finish is then the day it would have taken.
 */
function layOut<T extends { remainingWeight: number; examDate: string; studyDeadline: string; input: CoursePlanInput }>(queue: T[], perDay: number, firstDay: string, offDays: Set<string>): Map<T, string> {
	const finishes = new Map<T, string>();
	const left = new Map(queue.map((course) => [course, course.remainingWeight]));
	const end = addDays(firstDay, HORIZON_DAYS);
	for (let date = firstDay; date < end && left.size > 0; date = addDays(date, 1)) {
		for (const [course, rest] of left) {
			if (course.input.examDate === null || date < course.examDate) continue;
			finishes.set(course, addDays(later(course.studyDeadline, firstDay), Math.ceil(rest / perDay - EPSILON) - 1));
			left.delete(course);
		}
		if (offDays.has(date)) continue;
		let capacity = perDay;
		for (const [course, rest] of left) {
			if (capacity <= EPSILON) break;
			const spent = Math.min(rest, capacity);
			capacity -= spent;
			if (rest - spent <= EPSILON) {
				finishes.set(course, date);
				left.delete(course);
			} else left.set(course, rest - spent);
		}
	}
	return finishes;
}

/** A single course, on its own. The app always plans the whole semester (planSemester). */
export function planCourse(input: CoursePlanInput, today: string, period: StudyPeriod = { start: addDays(today, -60), intensive: true }): CoursePlan {
	return planSemester([input], today, period).plans[0];
}

const statusRank: Record<PlanStatus, number> = { exam_today: 0, behind: 1, watch: 2, no_pace: 3, measuring: 4, on_track: 5, ahead: 6, undated: 7, done: 8, empty: 9, past: 10 };

/** Most urgent first: exam today, then courses needing the highest daily effort, those without a date last. */
export function compareUrgency(a: CoursePlan, b: CoursePlan): number {
	const activeA = a.chaptersPerDay !== null || a.status === 'exam_today';
	const activeB = b.chaptersPerDay !== null || b.status === 'exam_today';
	if (activeA !== activeB) return activeA ? -1 : 1;
	if (a.status === 'exam_today' || b.status === 'exam_today') return statusRank[a.status] - statusRank[b.status];
	if (activeA && activeB) {
		if (a.examDateIsEstimated !== b.examDateIsEstimated) return a.examDateIsEstimated ? 1 : -1;
		const byLoad = (b.percentPerDay ?? 0) - (a.percentPerDay ?? 0);
		if (Math.abs(byLoad) > 1e-9) return byLoad;
		return a.daysLeft - b.daysLeft;
	}
	return statusRank[a.status] - statusRank[b.status] || a.examDate.localeCompare(b.examDate);
}
