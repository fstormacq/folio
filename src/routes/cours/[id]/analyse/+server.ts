import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { todayInTimeZone } from '$lib/server/domain/semester';
import { courseInsight } from '$lib/server/services/insights';
import { ownedCourse } from '$lib/server/services/ownership';
import { chaptersOfCourse, summarizeCourse } from '$lib/server/services/overview';

/** Writes the analysis of a course with the local model. Null when unavailable. */
export const POST: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) throw error(401, 'Connecte-toi.');
	const owned = ownedCourse(locals.user.id, params.id);
	if (!owned) throw error(404, 'Ce cours est introuvable.');
	const today = todayInTimeZone();
	const chapters = chaptersOfCourse(owned.course.id);
	const course = summarizeCourse(owned.course, chapters, owned.semester, today);
	return json(await courseInsight(locals.user.id, course, today, chapters).generate());
};
