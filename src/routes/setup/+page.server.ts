import { fail, redirect } from '@sveltejs/kit';
import { randomUUID } from 'node:crypto';
import type { Actions, PageServerLoad } from './$types';
import { createSession, SESSION_COOKIE, sessionCookieOptions } from '$lib/server/auth/session';
import { hashPassword } from '$lib/server/auth/password';
import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';
import { accountInput, formObject } from '$lib/server/validation';

export const load: PageServerLoad = async () => {
	if (await db.select({ id: users.id }).from(users).get()) throw redirect(303, '/login');
	return {};
};

export const actions: Actions = {
	default: async ({ request, cookies }) => {
		if (await db.select({ id: users.id }).from(users).get()) throw redirect(303, '/login');

		const parsed = accountInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: parsed.error.issues[0]?.message ?? 'Vérifie les champs.' });
		const credentials = await hashPassword(parsed.data.password);
		const id = randomUUID();

		try {
			const created = db.transaction(() => {
				if (db.select({ id: users.id }).from(users).get()) return false;
				db.insert(users).values({
					id,
					username: parsed.data.username.toLowerCase(),
					passwordHash: credentials.hash,
					passwordSalt: credentials.salt,
					role: 'admin',
					isActive: true,
					activeSemesterId: null,
					createdAt: new Date().toISOString()
				}).run();
				return true;
			});
			if (!created) return fail(409, { error: 'Un compte vient d’être créé. Connecte-toi.' });
		} catch {
			return fail(409, { error: 'Initialisation impossible. Le nom de compte est peut-être déjà utilisé.' });
		}

		const token = createSession(id, true);
		cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
		throw redirect(303, '/');
	}
};
