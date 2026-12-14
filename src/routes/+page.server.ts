import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getSemesterPhase, nextPhaseDate } from '$lib/server/domain/semester';
import { compareUrgency, dailyChapterLoad } from '$lib/server/domain/study-plan';
import { semesterCourses } from '$lib/server/services/overview';
import { createCourse, createCourses } from '$lib/server/actions/courses';
import { createSemester } from '$lib/server/actions/semesters';

export const load: PageServerLoad = async ({ locals, parent }) => {
	if (!locals.user) throw redirect(303, '/login');
	const { activeSemester, today } = await parent();
	if (!activeSemester) return { overview: null };
	const { courses, progress } = semesterCourses(activeSemester, today);
	const phase = getSemesterPhase(activeSemester, today);
	const planned = [...courses].sort((a, b) => compareUrgency(a.plan, b.plan));
	return {
		overview: {
			phase,
			nextPhaseDate: nextPhaseDate(activeSemester, phase, today),
			courses,
			progress,
			planOrder: planned.map((course) => course.id),
			dailyLoad: dailyChapterLoad(courses.map((course) => course.plan))
		}
	};
};

export const actions: Actions = { createCourse, createCourses, createSemester };
