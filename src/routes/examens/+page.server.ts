import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { semesterExams } from '$lib/server/services/exam-overview';
import { setExamGrade } from '$lib/server/actions/courses';
import { sessionInsight } from '$lib/server/services/insights';

export const load: PageServerLoad = async ({ locals, parent }) => {
	if (!locals.user) throw redirect(303, '/login');
	const { activeSemester, today } = await parent();
	if (!activeSemester) return { session: null, totals: null, aiSession: null };
	const { session, totals } = semesterExams(activeSemester, today);
	return { session, totals, aiSession: sessionInsight(locals.user.id, activeSemester.id, session, today).peek() };
};

export const actions: Actions = { setExamGrade };
