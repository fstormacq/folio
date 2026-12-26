import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getSemesterPhase, nextPhaseDate, todayInTimeZone } from '$lib/server/domain/semester';
import { compareUrgency } from '$lib/server/domain/study-plan';
import { semesterCourses } from '$lib/server/services/overview';
import { resolveSemesters } from '$lib/server/services/active-semester';
import { peekDayPlan, refreshDayPlan } from '$lib/server/services/day-plan';
import { createCourse, createCourses } from '$lib/server/actions/courses';
import { createSemester } from '$lib/server/actions/semesters';

export const load: PageServerLoad = async ({ locals, parent }) => {
	if (!locals.user) throw redirect(303, '/login');
	const { activeSemester, today } = await parent();
	if (!activeSemester) return { overview: null, day: null };
	const { courses, progress, pace, fallbackPages } = semesterCourses(activeSemester, today);
	const phase = getSemesterPhase(activeSemester, today);
	const planned = [...courses].sort((a, b) => compareUrgency(a.plan, b.plan));
	return {
		day: peekDayPlan(locals.user.id, activeSemester, today),
		overview: {
			phase,
			nextPhaseDate: nextPhaseDate(activeSemester, phase, today),
			courses,
			progress,
			planOrder: planned.map((course) => course.id),
			pace,
			inPages: fallbackPages !== null
		}
	};
};

export const actions: Actions = {
	createCourse,
	createCourses,
	createSemester,
	refreshDay: async ({ locals }) => {
		if (!locals.user) throw redirect(303, '/login');
		const today = todayInTimeZone();
		const { active } = resolveSemesters(locals.user, today);
		if (!active) return fail(400, { error: 'Aucun quadrimestre affiché.' });
		refreshDayPlan(locals.user.id, active, today);
		return { ok: true };
	}
};
