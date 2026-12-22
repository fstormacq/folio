import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { todayInTimeZone } from '$lib/server/domain/semester';
import { resolveSemesters } from '$lib/server/services/active-semester';
import { semesterExams } from '$lib/server/services/exam-overview';
import { sessionInsight } from '$lib/server/services/insights';

/** Writes the session message with the local model. Null when unavailable. */
export const POST: RequestHandler = async ({ locals }) => {
	if (!locals.user) throw error(401, 'Connecte-toi.');
	const today = todayInTimeZone();
	const { active } = resolveSemesters(locals.user, today);
	if (!active) return json(null);
	const { session } = semesterExams(active, today);
	return json(await sessionInsight(locals.user.id, active.id, session, today).generate());
};
