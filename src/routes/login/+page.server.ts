import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { createSession, SESSION_COOKIE, sessionCookieOptions } from '$lib/server/auth/session';
import { verifyPassword } from '$lib/server/auth/password';
import { db } from '$lib/server/db';
import { loginAttempts, users } from '$lib/server/db/schema';
import { formObject } from '$lib/server/validation';
import type { Actions, PageServerLoad } from './$types';

const MAX_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

export const load: PageServerLoad = async () => {
	if (!(await db.select({ id: users.id }).from(users).get())) {
		throw redirect(303, '/setup');
	}
	return {};
};

export const actions: Actions = {
	default: async ({ request, cookies }) => {
		const form = formObject(await request.formData());
		const username = (form.username ?? '').trim().toLowerCase();
		const password = form.password ?? '';
		if (username.length < 3 || username.length > 64 || password.length === 0 || password.length > 128) {
			return fail(400, { error: 'Identifiant ou mot de passe incorrect.' });
		}

		const now = new Date();
		const account = await db.select().from(users).where(eq(users.username, username)).get();
		const matchesUsername = account?.isActive === true && account.username.toLowerCase() === username;
		const attemptKey = matchesUsername ? account.username : '__unknown__';
		const attempt = await db.select().from(loginAttempts).where(eq(loginAttempts.username, attemptKey)).get();
		if (attempt?.lockedUntil && attempt.lockedUntil > now.toISOString()) {
			return fail(429, { error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
		}

		const passwordMatches = account
			? await verifyPassword(password, account.passwordSalt, account.passwordHash)
			: await verifyPassword(password, 'bootstrap-placeholder-salt', '00');

		if (!account || !matchesUsername || !passwordMatches) {
			db.transaction(() => {
				const latest = db.select().from(loginAttempts).where(eq(loginAttempts.username, attemptKey)).get();
				const failures = (latest?.failures ?? 0) + 1;
				const lockedUntil = failures >= MAX_FAILURES ? new Date().valueOf() + LOCKOUT_MS : null;
				const lockTime = lockedUntil ? new Date(lockedUntil).toISOString() : null;
				db.insert(loginAttempts).values({ username: attemptKey, failures, lockedUntil: lockTime })
					.onConflictDoUpdate({ target: loginAttempts.username, set: { failures, lockedUntil: lockTime } }).run();
			});
			return fail(400, { error: 'Identifiant ou mot de passe incorrect.' });
		}

		await db.delete(loginAttempts).where(eq(loginAttempts.username, attemptKey)).run();
		const token = createSession(account.id, true);
		cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
		throw redirect(303, '/');
	}
};
