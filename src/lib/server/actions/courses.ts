import { fail, redirect, type Action } from '@sveltejs/kit';
import { eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from '$lib/server/db';
import { courses } from '$lib/server/db/schema';
import { ownedCourse, semesterForUser } from '$lib/server/services/ownership';
import { courseInput, coursesBulkInput, courseUpdateInput, examGradeInput, formObject, idInput, issueMessage } from '$lib/server/validation';
import { requireUser, timestamp } from './common';

async function nextPosition(semesterId: string) {
	const next = await db.select({ value: sql<number>`coalesce(max(${courses.position}), -1) + 1` })
		.from(courses).where(eq(courses.semesterId, semesterId)).get();
	return next?.value ?? 0;
}

function examBeforeSemester(examDate: string | null, semesterStart: string) {
	return examDate !== null && examDate < semesterStart;
}

export const createCourse: Action = async (event) => {
	const user = requireUser(event);
	const form = formObject(await event.request.formData());
	const parsed = courseInput.safeParse(form);
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error), courseName: form.name ?? '' });
	const semester = semesterForUser(user.id, parsed.data.semesterId);
	if (!semester) return fail(404, { error: 'Ce quadrimestre est introuvable.' });
	if (examBeforeSemester(parsed.data.examDate, semester.startDate)) {
		return fail(400, { error: 'L’examen ne peut pas précéder le début du quadrimestre.', courseName: parsed.data.name });
	}
	const { semesterId, ...fields } = parsed.data;
	const id = randomUUID();
	const now = timestamp();
	await db.insert(courses).values({ id, semesterId, ...fields, position: await nextPosition(semesterId), createdAt: now, updatedAt: now }).run();
	throw redirect(303, `/cours/${id}`);
};

export const createCourses: Action = async (event) => {
	const user = requireUser(event);
	const parsed = coursesBulkInput.safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	if (!semesterForUser(user.id, parsed.data.semesterId)) return fail(404, { error: 'Ce quadrimestre est introuvable.' });
	const start = await nextPosition(parsed.data.semesterId);
	const now = timestamp();
	db.transaction((tx) => {
		parsed.data.names.forEach((name, index) => {
			tx.insert(courses).values({ id: randomUUID(), semesterId: parsed.data.semesterId, name, position: start + index, createdAt: now, updatedAt: now }).run();
		});
	});
	const count = parsed.data.names.length;
	return { ok: true, message: `${count} cours ajouté${count > 1 ? 's' : ''}` };
};

export const updateCourse: Action = async (event) => {
	const user = requireUser(event);
	const parsed = courseUpdateInput.safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const owned = ownedCourse(user.id, parsed.data.courseId);
	if (!owned) return fail(404, { error: 'Ce cours est introuvable.' });
	if (examBeforeSemester(parsed.data.examDate, owned.semester.startDate)) {
		return fail(400, { error: 'L’examen ne peut pas précéder le début du quadrimestre.' });
	}
	const { courseId, ...fields } = parsed.data;
	await db.update(courses).set({ ...fields, updatedAt: timestamp() }).where(eq(courses.id, courseId)).run();
	return { ok: true, message: 'Cours enregistré' };
};

export const deleteCourse: Action = async (event) => {
	const user = requireUser(event);
	const parsed = idInput('courseId').safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const owned = ownedCourse(user.id, parsed.data.courseId as string);
	if (!owned) return fail(404, { error: 'Ce cours est introuvable.' });
	await db.delete(courses).where(eq(courses.id, owned.course.id)).run();
	throw redirect(303, '/');
};

export const setExamGrade: Action = async (event) => {
	const user = requireUser(event);
	const parsed = examGradeInput.safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const owned = ownedCourse(user.id, parsed.data.courseId);
	if (!owned) return fail(404, { error: 'Ce cours est introuvable.' });
	await db.update(courses).set({ examGrade: parsed.data.grade, updatedAt: timestamp() }).where(eq(courses.id, owned.course.id)).run();
	return { ok: true, message: parsed.data.grade === null ? 'Note effacée' : 'Note enregistrée' };
};
