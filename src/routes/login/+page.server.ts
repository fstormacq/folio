import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { clearAttempts, reserveAttempt } from '$lib/server/auth/login-throttle';
import { createSession, SESSION_COOKIE, sessionCookieOptions } from '$lib/server/auth/session';
import { verifyPassword } from '$lib/server/auth/password';
import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';
import { formObject } from '$lib/server/validation';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	if (!(await db.select({ id: users.id }).from(users).get())) {
		throw redirect(303, '/setup');
	}
	return {};
};

export const actions: Actions = {
	default: async ({ request, cookies, getClientAddress }) => {
		const form = formObject(await request.formData());
		const username = (form.username ?? '').trim().toLowerCase();
		const password = form.password ?? '';
		if (username.length < 3 || username.length > 64 || password.length === 0 || password.length > 128) {
			return fail(400, { error: 'Identifiant ou mot de passe incorrect.' });
		}

		const address = getClientAddress();
		if (!reserveAttempt(username, address)) {
			return fail(429, { error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
		}

		const account = await db.select().from(users).where(eq(users.username, username)).get();
		// Unknown names still pay for a scrypt, so that timing does not reveal which accounts exist.
		const passwordMatches = account
			? await verifyPassword(password, account.passwordSalt, account.passwordHash)
			: await verifyPassword(password, 'bootstrap-placeholder-salt', '00');

		if (!account?.isActive || !passwordMatches) {
			return fail(400, { error: 'Identifiant ou mot de passe incorrect.' });
		}

		clearAttempts(username, address);
		const token = createSession(account.id, true);
		cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
		throw redirect(303, '/');
	}
};
