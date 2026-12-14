import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { chapters, courses, semesters } from '$lib/server/db/schema';

export function semestersForUser(userId: string) {
	return db.select().from(semesters).where(eq(semesters.userId, userId)).orderBy(desc(semesters.startDate)).all();
}

export function semesterForUser(userId: string, semesterId: string) {
	return db.select().from(semesters)
		.where(and(eq(semesters.id, semesterId), eq(semesters.userId, userId))).get();
}

export function courseForUser(userId: string, semesterId: string, courseId: string) {
	return db.select({ id: courses.id }).from(courses)
		.innerJoin(semesters, eq(courses.semesterId, semesters.id))
		.where(and(eq(courses.id, courseId), eq(semesters.userId, userId), eq(semesters.id, semesterId))).get();
}

export function chapterForUser(userId: string, semesterId: string, chapterId: string) {
	return db.select({
		id: chapters.id,
		courseId: chapters.courseId,
		seenStatus: chapters.seenStatus,
		seenStartedOn: chapters.seenStartedOn,
		seenCompletedOn: chapters.seenCompletedOn,
		notesStatus: chapters.notesStatus,
		notesStartedOn: chapters.notesStartedOn,
		notesCompletedOn: chapters.notesCompletedOn,
		studyStatus: chapters.studyStatus,
		studyStartedOn: chapters.studyStartedOn,
		studyCompletedOn: chapters.studyCompletedOn
	}).from(chapters)
		.innerJoin(courses, eq(chapters.courseId, courses.id))
		.innerJoin(semesters, eq(courses.semesterId, semesters.id))
		.where(and(eq(chapters.id, chapterId), eq(semesters.userId, userId), eq(semesters.id, semesterId))).get();
}

/** A course owned by the user, in any of their semesters. */
export function ownedCourse(userId: string, courseId: string) {
	return db.select({ course: courses, semester: semesters }).from(courses)
		.innerJoin(semesters, eq(courses.semesterId, semesters.id))
		.where(and(eq(courses.id, courseId), eq(semesters.userId, userId))).get();
}

/** A chapter owned by the user, in any of their semesters. */
export function ownedChapter(userId: string, chapterId: string) {
	return db.select({ chapter: chapters }).from(chapters)
		.innerJoin(courses, eq(chapters.courseId, courses.id))
		.innerJoin(semesters, eq(courses.semesterId, semesters.id))
		.where(and(eq(chapters.id, chapterId), eq(semesters.userId, userId))).get()?.chapter;
}

/** Owned chapters among the given ids. Callers must compare lengths to reject foreign ids. */
export function ownedChapters(userId: string, chapterIds: string[]) {
	if (chapterIds.length === 0) return [];
	return db.select({ chapter: chapters }).from(chapters)
		.innerJoin(courses, eq(chapters.courseId, courses.id))
		.innerJoin(semesters, eq(courses.semesterId, semesters.id))
		.where(and(inArray(chapters.id, chapterIds), eq(semesters.userId, userId))).all().map((row) => row.chapter);
}
