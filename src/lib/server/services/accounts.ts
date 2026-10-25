import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';

export function hasAnyUsers() {
	return Boolean(db.select({ id: users.id }).from(users).get());
}
