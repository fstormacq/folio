import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { examSession } from '$lib/server/domain/exam-session';
import { semesterCourses } from '$lib/server/services/overview';
import { setExamGrade } from '$lib/server/actions/courses';
import { sessionInsight } from '$lib/server/services/insights';

export const load: PageServerLoad = async ({ locals, parent }) => {
	if (!locals.user) throw redirect(303, '/login');
	const { activeSemester, today } = await parent();
	if (!activeSemester) return { session: null, totals: null, aiSession: null };
	const { courses, progress } = semesterCourses(activeSemester, today);
	const session = examSession(courses.map((course) => ({
		id: course.id,
		name: course.name,
		credits: course.credits,
		examDate: course.examDate,
		examTime: course.examTime,
		examGrade: course.examGrade,
		studyPercent: course.plan.total ? (course.plan.studied / course.plan.total) * 100 : null,
		chaptersRemaining: course.plan.remaining,
		planStatus: course.plan.status
	})), today);
	// Not awaited: a cache miss is streamed to the page once the local model has answered.
	return { session, totals: progress, aiSession: sessionInsight(locals.user.id, activeSemester.id, session, today) };
};

export const actions: Actions = { setExamGrade };
