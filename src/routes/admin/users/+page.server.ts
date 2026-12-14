import { error, fail, redirect } from '@sveltejs/kit';
import { and, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Actions, PageServerLoad } from './$types';
import { hashPassword } from '$lib/server/auth/password';
import { createSession, SESSION_COOKIE, sessionCookieOptions } from '$lib/server/auth/session';
import { db } from '$lib/server/db';
import { loginAttempts, sessions, users } from '$lib/server/db/schema';
import { formObject, passwordResetInput, userActiveInput, userDeleteInput, userInput, userRoleInput } from '$lib/server/validation';

function requireAdmin(user: App.Locals['user']) {
	if (!user) throw redirect(303, '/login');
	if (user.role !== 'admin') throw error(403, 'Cette page est réservée aux administrateurs.');
	return user;
}

function activeAdminCount() {
	return db.select({ count: sql<number>`count(*)` }).from(users)
		.where(and(eq(users.role, 'admin'), eq(users.isActive, true))).get()?.count ?? 0;
}

export const load: PageServerLoad = async ({ locals }) => {
	const admin = requireAdmin(locals.user);
	const accounts = await db.select({
		id: users.id,
		username: users.username,
		role: users.role,
		isActive: users.isActive,
		createdAt: users.createdAt
	}).from(users).orderBy(users.username).all();
	return { currentUserId: admin.id, accounts };
};

export const actions: Actions = {
	createUser: async ({ request, locals }) => {
		requireAdmin(locals.user);
		const parsed = userInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: parsed.error.issues[0]?.message ?? 'Vérifie les champs.' });
		const password = await hashPassword(parsed.data.password);
		try {
			await db.insert(users).values({
				id: randomUUID(),
				username: parsed.data.username.toLowerCase(),
				passwordHash: password.hash,
				passwordSalt: password.salt,
				role: parsed.data.role,
				isActive: true,
				activeSemesterId: null,
				createdAt: new Date().toISOString()
			}).run();
		} catch {
			return fail(409, { error: 'Impossible de créer ce compte. Vérifie que son nom n’est pas déjà utilisé.' });
		}
		return { ok: true, message: 'Compte créé' };
	},

	setActive: async ({ request, locals }) => {
		const admin = requireAdmin(locals.user);
		const parsed = userActiveInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: 'Demande invalide.' });
		const active = parsed.data.active === 'true';
		const result = db.transaction(() => {
			const target = db.select().from(users).where(eq(users.id, parsed.data.userId)).get();
			if (!target) return 'missing';
			if (!active && target.id === admin.id) return 'self';
			if (!active && target.role === 'admin' && target.isActive && activeAdminCount() <= 1) return 'last-admin';
			db.update(users).set({ isActive: active }).where(eq(users.id, target.id)).run();
			if (!active) db.delete(sessions).where(eq(sessions.userId, target.id)).run();
			return 'ok';
		});
		if (result === 'missing') return fail(404, { error: 'Ce compte est introuvable.' });
		if (result === 'self') return fail(400, { error: 'Tu ne peux pas désactiver ton propre compte.' });
		if (result === 'last-admin') return fail(400, { error: 'Il faut garder au moins un administrateur actif.' });
		return { ok: true, message: active ? 'Accès réactivé' : 'Accès désactivé' };
	},

	deleteUser: async ({ request, locals }) => {
		const admin = requireAdmin(locals.user);
		const parsed = userDeleteInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: 'Demande invalide.' });
		const result = db.transaction(() => {
			const target = db.select().from(users).where(eq(users.id, parsed.data.userId)).get();
			if (!target) return 'missing';
			if (target.id === admin.id) return 'self';
			if (target.role === 'admin' && target.isActive && activeAdminCount() <= 1) return 'last-admin';
			// Semesters, courses, chapters and sessions are removed by ON DELETE CASCADE.
			db.delete(users).where(eq(users.id, target.id)).run();
			db.delete(loginAttempts).where(eq(loginAttempts.username, target.username)).run();
			return 'ok';
		});
		if (result === 'missing') return fail(404, { error: 'Ce compte est introuvable.' });
		if (result === 'self') return fail(400, { error: 'Tu ne peux pas supprimer ton propre compte.' });
		if (result === 'last-admin') return fail(400, { error: 'Il faut garder au moins un administrateur actif.' });
		return { ok: true, message: 'Compte supprimé' };
	},

	setRole: async ({ request, locals }) => {
		const admin = requireAdmin(locals.user);
		const parsed = userRoleInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: 'Demande invalide.' });
		const result = db.transaction(() => {
			const target = db.select().from(users).where(eq(users.id, parsed.data.userId)).get();
			if (!target) return 'missing';
			if (target.id === admin.id && parsed.data.role !== 'admin') return 'self';
			if (target.isActive && target.role === 'admin' && parsed.data.role !== 'admin' && activeAdminCount() <= 1) return 'last-admin';
			db.update(users).set({ role: parsed.data.role }).where(eq(users.id, target.id)).run();
			return 'ok';
		});
		if (result === 'missing') return fail(404, { error: 'Ce compte est introuvable.' });
		if (result === 'self') return fail(400, { error: 'Tu ne peux pas retirer le rôle admin de ton propre compte.' });
		if (result === 'last-admin') return fail(400, { error: 'Il faut garder au moins un administrateur actif.' });
		return { ok: true, message: 'Rôle mis à jour' };
	},

	resetPassword: async ({ request, locals, cookies }) => {
		const admin = requireAdmin(locals.user);
		const parsed = passwordResetInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: parsed.error.issues[0]?.message ?? 'Vérifie le mot de passe.' });
		const target = await db.select({ id: users.id }).from(users).where(eq(users.id, parsed.data.userId)).get();
		if (!target) return fail(404, { error: 'Ce compte est introuvable.' });
		const password = await hashPassword(parsed.data.password);
		await db.transaction((tx) => {
			tx.update(users).set({ passwordHash: password.hash, passwordSalt: password.salt }).where(eq(users.id, target.id)).run();
			tx.delete(sessions).where(eq(sessions.userId, target.id)).run();
		});
		if (target.id === admin.id) {
			cookies.set(SESSION_COOKIE, createSession(admin.id), sessionCookieOptions());
		}
		return { ok: true, message: 'Mot de passe réinitialisé' };
	}
};
