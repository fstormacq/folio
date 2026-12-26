import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { todayInTimeZone } from '$lib/server/domain/semester';
import { resolveSemesters } from '$lib/server/services/active-semester';
import { generateDayPlan } from '$lib/server/services/day-plan';

/** Lets the local model choose the tasks of the day. Null when unavailable. */
export const POST: RequestHandler = async ({ locals }) => {
	if (!locals.user) throw error(401, 'Connecte-toi.');
	const today = todayInTimeZone();
	const { active } = resolveSemesters(locals.user, today);
	return json(active ? await generateDayPlan(locals.user.id, active, today) : null);
};
