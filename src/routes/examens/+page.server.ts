import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { examSession } from '$lib/server/domain/exam-session';
import { semesterCourses } from '$lib/server/services/overview';
import { setExamGrade } from '$lib/server/actions/courses';

export const load: PageServerLoad = async ({ locals, parent }) => {
	if (!locals.user) throw redirect(303, '/login');
	const { activeSemester, today } = await parent();
	if (!activeSemester) return { session: null, totals: null };
	const { courses, progress } = semesterCourses(activeSemester, today);
	const session = examSession(courses.map((course) => ({
		id: course.id,
		name: course.name,
		credits: course.credits,
		examDate: course.examDate,
		examTime: course.examTime,
		examGrade: course.examGrade,
		studyPercent: course.plan.total ? (course.plan.studied / course.plan.total) * 100 : null,
		chaptersRemaining: course.plan.remaining
	})), today);
	return { session, totals: progress };
};

export const actions: Actions = { setExamGrade };
