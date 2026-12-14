import { redirect } from '@sveltejs/kit';
import { count, eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { db } from '$lib/server/db';
import { chapters, courses, semesters } from '$lib/server/db/schema';
import { archiveSemester, createSemester, deleteSemester, selectSemester, updateSemester } from '$lib/server/actions/semesters';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) throw redirect(303, '/login');
	const courseCounts = db.select({ semesterId: courses.semesterId, value: count() }).from(courses)
		.innerJoin(semesters, eq(courses.semesterId, semesters.id))
		.where(eq(semesters.userId, locals.user.id)).groupBy(courses.semesterId).all();
	const chapterCounts = db.select({ semesterId: courses.semesterId, value: count() }).from(chapters)
		.innerJoin(courses, eq(chapters.courseId, courses.id))
		.innerJoin(semesters, eq(courses.semesterId, semesters.id))
		.where(eq(semesters.userId, locals.user.id)).groupBy(courses.semesterId).all();
	const full = db.select().from(semesters).where(eq(semesters.userId, locals.user.id)).all();
	return {
		details: full.map((semester) => ({
			...semester,
			courseCount: courseCounts.find((row) => row.semesterId === semester.id)?.value ?? 0,
			chapterCount: chapterCounts.find((row) => row.semesterId === semester.id)?.value ?? 0
		}))
	};
};

export const actions: Actions = { createSemester, updateSemester, selectSemester, archiveSemester, deleteSemester };
