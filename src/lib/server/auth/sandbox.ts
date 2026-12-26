import { dev } from '$app/environment';
import { and, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';

/**
 * The account signed in without a password by `npm run dev`, or null.
 * `dev` is a build-time constant: this can never be true in a production build.
 */
export function sandboxUser() {
	if (!dev || process.env.FOLIO_SANDBOX !== '1') return null;
	return db.select().from(users).where(and(eq(users.username, 'sandbox'), eq(users.isActive, true))).get() ?? null;
}
