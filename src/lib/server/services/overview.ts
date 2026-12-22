import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { chapters, courses } from '$lib/server/db/schema';
import { planCourse } from '$lib/server/domain/study-plan';
import type { Axis, Chapter, CourseSummary, Progress, Semester } from '$lib/types';

const axes: Axis[] = ['seen', 'notes', 'study'];

export function progressOf(items: Pick<Chapter, 'seenStatus' | 'notesStatus' | 'studyStatus'>[], expected: number | null = null): Progress {
	const total = Math.max(expected ?? 0, items.length);
	return Object.fromEntries(axes.map((axis) => {
		const done = items.filter((chapter) => chapter[`${axis}Status`] === 'done').length;
		const inProgress = items.filter((chapter) => chapter[`${axis}Status`] === 'in_progress').length;
		return [axis, { done, inProgress, total, percent: total ? Math.round((done / total) * 100) : null }];
	})) as Progress;
}

type CourseRow = typeof courses.$inferSelect;

export function summarizeCourse(course: CourseRow, items: Chapter[], semester: Semester, today: string): CourseSummary {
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
		progress: progressOf(items, course.expectedChapterCount),
		plan: planCourse({ chapters: items, expectedChapterCount: course.expectedChapterCount, examDate: course.examDate, fallbackExamDate: semester.examStartDate, graded: course.examGrade !== null }, today)
	};
}

export function chaptersOfCourse(courseId: string): Chapter[] {
	return db.select().from(chapters).where(eq(chapters.courseId, courseId))
		.orderBy(asc(chapters.position), asc(chapters.createdAt)).all() as Chapter[];
}

/** Every course of a semester with its aggregates and plan, in two queries. */
export function semesterCourses(semester: Semester, today: string) {
	const courseRows = db.select().from(courses).where(eq(courses.semesterId, semester.id))
		.orderBy(asc(courses.position), asc(courses.createdAt)).all();
	const chapterRows = courseRows.length
		? (db.select().from(chapters).where(inArray(chapters.courseId, courseRows.map((course) => course.id))).all() as (Chapter & { courseId: string })[])
		: [];
	const byCourse = new Map<string, Chapter[]>();
	for (const chapter of chapterRows) {
		const list = byCourse.get(chapter.courseId) ?? [];
		list.push(chapter);
		byCourse.set(chapter.courseId, list);
	}
	const summaries = courseRows.map((course) => summarizeCourse(course, byCourse.get(course.id) ?? [], semester, today));
	return { courses: summaries, progress: combineProgress(summaries.map((course) => course.progress)) };
}

/** Sums course progress so that expected (not yet listed) chapters count in the overall view. */
export function combineProgress(list: Progress[]): Progress {
	return Object.fromEntries(axes.map((axis) => {
		const done = list.reduce((sum, item) => sum + item[axis].done, 0);
		const inProgress = list.reduce((sum, item) => sum + item[axis].inProgress, 0);
		const total = list.reduce((sum, item) => sum + item[axis].total, 0);
		return [axis, { done, inProgress, total, percent: total ? Math.round((done / total) * 100) : null }];
	})) as Progress;
}
