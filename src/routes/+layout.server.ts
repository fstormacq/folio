import type { LayoutServerLoad } from './$types';
import { todayInTimeZone } from '$lib/server/domain/semester';
import { resolveSemesters } from '$lib/server/services/active-semester';

export const load: LayoutServerLoad = async ({ locals }) => {
	const today = todayInTimeZone();
	if (!locals.user) return { user: null, semesters: [], activeSemester: null, today };
	const { all, active } = resolveSemesters(locals.user, today);
	return {
		user: { username: locals.user.username, isAdmin: locals.user.role === 'admin' },
		semesters: all.map(({ id, name, academicYear, isArchived, startDate, endDate }) => ({ id, name, academicYear, isArchived, startDate, endDate })),
		activeSemester: active ? {
			id: active.id,
			name: active.name,
			academicYear: active.academicYear,
			startDate: active.startDate,
			preBlocusStartDate: active.preBlocusStartDate,
			preBlocusEndDate: active.preBlocusEndDate,
			breakDate: active.breakDate,
			examStartDate: active.examStartDate,
			endDate: active.endDate,
			isArchived: active.isArchived
		} : null,
		today
	};
};
