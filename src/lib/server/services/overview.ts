import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { chapters, courses } from '$lib/server/db/schema';
import { averagePages, chapterWeights } from '$lib/server/domain/chapter-weight';
import { asOfMorning } from '$lib/server/domain/daily-plan';
import { studyPeriod } from '$lib/server/domain/semester';
import { planSemester, type CoursePlan } from '$lib/server/domain/study-plan';
import type { Axis, Chapter, CourseSummary, Progress, Semester } from '$lib/types';

const axes: Axis[] = ['seen', 'notes', 'study'];

/** 100 % only when everything is done, however small the rest. */
function percentOf(doneWeight: number, totalWeight: number, complete: boolean): number | null {
	if (!totalWeight) return null;
	return complete ? 100 : Math.min(99, Math.round((doneWeight / totalWeight) * 100));
}

export function progressOf(items: Pick<Chapter, 'seenStatus' | 'notesStatus' | 'studyStatus' | 'pages' | 'effort'>[], expected: number | null = null, fallbackPages: number | null = null): Progress {
	const total = Math.max(expected ?? 0, items.length);
	const { weights, unlisted } = chapterWeights(items, fallbackPages);
	const totalWeight = weights.reduce((sum, weight) => sum + weight, 0) + (total - items.length) * unlisted;
	return Object.fromEntries(axes.map((axis) => {
		const done = items.filter((chapter) => chapter[`${axis}Status`] === 'done').length;
		const inProgress = items.filter((chapter) => chapter[`${axis}Status`] === 'in_progress').length;
		const doneWeight = weights.reduce((sum, weight, index) => sum + (items[index][`${axis}Status`] === 'done' ? weight : 0), 0);
		return [axis, { done, inProgress, total, doneWeight, totalWeight, percent: percentOf(doneWeight, totalWeight, done === total) }];
	})) as Progress;
}

type CourseRow = typeof courses.$inferSelect;

function summarizeCourse(course: CourseRow, items: Chapter[], plan: CoursePlan, fallbackPages: number | null): CourseSummary {
	return {
		id: course.id,
		name: course.name,
		universityCode: course.universityCode,
		description: course.description,
		credits: course.credits,
		examDate: course.examDate,
		examTime: course.examTime,
		expectedChapterCount: course.expectedChapterCount,
		examGrade: course.examGrade,
		chapterCount: items.length,
		progress: progressOf(items, course.expectedChapterCount, fallbackPages),
		plan
	};
}

/**
 * Every course of a semester with its chapters, aggregates and plan, in two queries.
 * A course is never summarized alone: weights and pace depend on the whole semester.
 * `asOf: 'morning'` leaves out what was done today.
 */
export function semesterCourses(semester: Semester, today: string, asOf: 'now' | 'morning' = 'now') {
	const courseRows = db.select().from(courses).where(eq(courses.semesterId, semester.id))
		.orderBy(asc(courses.position), asc(courses.createdAt)).all();
	const chapterRows = courseRows.length
		? (db.select().from(chapters).where(inArray(chapters.courseId, courseRows.map((course) => course.id)))
			.orderBy(asc(chapters.position), asc(chapters.createdAt)).all() as (Chapter & { courseId: string })[])
		: [];
	const byCourse = new Map<string, Chapter[]>(courseRows.map((course) => [course.id, []]));
	for (const chapter of chapterRows) byCourse.get(chapter.courseId)?.push(asOf === 'morning' ? asOfMorning(chapter, today) : chapter);
	const fallbackPages = averagePages(chapterRows);
	const chapterWeight: Record<string, number> = {};
	const { plans, pace } = planSemester(courseRows.map((course) => {
		const items = byCourse.get(course.id) ?? [];
		const { weights, unlisted } = chapterWeights(items, fallbackPages);
		items.forEach((chapter, index) => (chapterWeight[chapter.id] = weights[index]));
		return { chapters: items, weights, unlistedWeight: unlisted, expectedChapterCount: course.expectedChapterCount, examDate: course.examDate, fallbackExamDate: semester.examStartDate, graded: course.examGrade !== null };
	}), today, studyPeriod(semester, today));
	const summaries = courseRows.map((course, index) => summarizeCourse(course, byCourse.get(course.id) ?? [], plans[index], fallbackPages));
	return { courses: summaries, pace, chapters: byCourse, weights: chapterWeight, fallbackPages, progress: combineProgress(summaries.map((course) => course.progress)) };
}

/** One course within its semester, or null when it is not there. */
export function courseOverview(semester: Semester, courseId: string, today: string) {
	const overview = semesterCourses(semester, today);
	const course = overview.courses.find((item) => item.id === courseId);
	if (!course) return null;
	return { course, chapters: overview.chapters.get(courseId) ?? [], weights: overview.weights };
}

/** Sums course progress so that expected (not yet listed) chapters count in the overall view. */
export function combineProgress(list: Progress[]): Progress {
	return Object.fromEntries(axes.map((axis) => {
		const sum = (key: 'done' | 'inProgress' | 'total' | 'doneWeight' | 'totalWeight') => list.reduce((value, item) => value + item[axis][key], 0);
		const [done, total, doneWeight, totalWeight] = [sum('done'), sum('total'), sum('doneWeight'), sum('totalWeight')];
		return [axis, { done, inProgress: sum('inProgress'), total, doneWeight, totalWeight, percent: percentOf(doneWeight, totalWeight, done === total) }];
	})) as Progress;
}
