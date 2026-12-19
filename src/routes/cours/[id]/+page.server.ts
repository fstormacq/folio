import { error, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { ownedCourse } from '$lib/server/services/ownership';
import { chaptersOfCourse, summarizeCourse } from '$lib/server/services/overview';
import { todayInTimeZone } from '$lib/server/domain/semester';
import * as chapterActions from '$lib/server/actions/chapters';
import { deleteCourse, updateCourse } from '$lib/server/actions/courses';
import { courseInsight } from '$lib/server/services/insights';

export const load: PageServerLoad = async ({ locals, params }) => {
	if (!locals.user) throw redirect(303, '/login');
	const owned = /^[0-9a-f-]{36}$/i.test(params.id) ? ownedCourse(locals.user.id, params.id) : undefined;
	if (!owned) throw error(404, 'Ce cours est introuvable.');
	const today = todayInTimeZone();
	const chapters = chaptersOfCourse(owned.course.id);
	const course = summarizeCourse(owned.course, chapters, owned.semester, today);
	return {
		course,
		// Not awaited: a cache miss is streamed to the page once the local model has answered.
		aiCourse: courseInsight(locals.user.id, course, today, chapters),
		courseSemester: { id: owned.semester.id, name: owned.semester.name, startDate: owned.semester.startDate, examStartDate: owned.semester.examStartDate, endDate: owned.semester.endDate },
		chapters
	};
};

export const actions: Actions = { ...chapterActions, updateCourse, deleteCourse };
