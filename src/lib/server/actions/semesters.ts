import { fail, redirect, type Action } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from '$lib/server/db';
import { semesters, users } from '$lib/server/db/schema';
import { semesterForUser } from '$lib/server/services/ownership';
import { formObject, idInput, issueMessage, semesterInput } from '$lib/server/validation';
import { requireUser, timestamp } from './common';

export const createSemester: Action = async (event) => {
	const user = requireUser(event);
	const parsed = semesterInput.safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const id = randomUUID();
	const now = timestamp();
	db.transaction((tx) => {
		tx.insert(semesters).values({ id, userId: user.id, ...parsed.data, isArchived: false, createdAt: now, updatedAt: now }).run();
		tx.update(users).set({ activeSemesterId: id }).where(eq(users.id, user.id)).run();
	});
	throw redirect(303, '/');
};

export const updateSemester: Action = async (event) => {
	const user = requireUser(event);
	const form = formObject(await event.request.formData());
	const parsed = semesterInput.safeParse(form);
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	if (!z.string().uuid().safeParse(form.semesterId).success || !semesterForUser(user.id, form.semesterId)) return fail(404, { error: 'Ce quadrimestre est introuvable.' });
	await db.update(semesters).set({ ...parsed.data, updatedAt: timestamp() }).where(eq(semesters.id, form.semesterId)).run();
	return { ok: true, message: 'Quadrimestre enregistré' };
};

export const selectSemester: Action = async (event) => {
	const user = requireUser(event);
	const parsed = idInput('semesterId').safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const semester = semesterForUser(user.id, parsed.data.semesterId as string);
	if (!semester) return fail(404, { error: 'Ce quadrimestre est introuvable.' });
	await db.update(users).set({ activeSemesterId: semester.id }).where(eq(users.id, user.id)).run();
	throw redirect(303, '/');
};

const archiveInput = z.object({ semesterId: z.string().uuid(), archived: z.enum(['true', 'false']) });

export const archiveSemester: Action = async (event) => {
	const user = requireUser(event);
	const parsed = archiveInput.safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	if (!semesterForUser(user.id, parsed.data.semesterId)) return fail(404, { error: 'Ce quadrimestre est introuvable.' });
	const archived = parsed.data.archived === 'true';
	await db.update(semesters).set({ isArchived: archived, updatedAt: timestamp() }).where(eq(semesters.id, parsed.data.semesterId)).run();
	return { ok: true, message: archived ? 'Quadrimestre archivé' : 'Quadrimestre restauré' };
};

export const deleteSemester: Action = async (event) => {
	const user = requireUser(event);
	const parsed = idInput('semesterId').safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const semester = semesterForUser(user.id, parsed.data.semesterId as string);
	if (!semester) return fail(404, { error: 'Ce quadrimestre est introuvable.' });
	// Courses and chapters cascade; users.active_semester_id is set to null by its foreign key.
	await db.delete(semesters).where(eq(semesters.id, semester.id)).run();
	return { ok: true, message: 'Quadrimestre supprimé' };
};
