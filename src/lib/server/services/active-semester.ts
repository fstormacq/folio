import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';
import { semestersForUser } from './ownership';

type User = { id: string; activeSemesterId: string | null };

/**
 * The user's semesters and the active one. When none is chosen, picks the semester
 * containing today, otherwise the most recent non-archived one, and remembers it.
 */
export function resolveSemesters(user: User, today: string) {
	const all = semestersForUser(user.id);
	let active = all.find((semester) => semester.id === user.activeSemesterId);
	if (!active) {
		const current = all.filter((semester) => !semester.isArchived);
		active = current.find((semester) => semester.startDate <= today && semester.endDate >= today) ?? current[0];
		if (active) db.update(users).set({ activeSemesterId: active.id }).where(eq(users.id, user.id)).run();
	}
	return { all, active: active ?? null };
}
