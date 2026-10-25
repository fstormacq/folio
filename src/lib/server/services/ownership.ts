import { and, desc, eq } from 'drizzle-orm';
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
