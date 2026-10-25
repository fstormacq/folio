import { fail, redirect } from '@sveltejs/kit';
import { eq, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Actions, PageServerLoad } from './$types';
import { hashSessionToken, SESSION_COOKIE } from '$lib/server/auth/session';
import { updateAxisProgress, validateAxisDates } from '$lib/server/domain/chapter-progress';
import { daysUntilExams, getSemesterPhase, nextPhaseDate, semesterTimeProgress, todayInTimeZone } from '$lib/server/domain/semester';
import { db, sqlite } from '$lib/server/db';
import { chapters, courses, semesters, sessions, users } from '$lib/server/db/schema';
import { chapterForUser, courseForUser, semesterForUser, semestersForUser } from '$lib/server/services/ownership';
import { chapterAxisInput, chapterInput, chapterUpdateInput, courseInput, courseUpdateInput, formObject, semesterInput } from '$lib/server/validation';

const timestamp = () => new Date().toISOString();
const issueMessage = (error: { issues: { message: string }[] }) => error.issues[0]?.message ?? 'Vérifie les champs saisis.';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (!locals.user) throw redirect(303, '/login');
	const currentUser = locals.user;
	const today = todayInTimeZone();
	const allSemesters = semestersForUser(currentUser.id);
	let activeSemesterId = currentUser.activeSemesterId;

	if (!activeSemesterId) {
		const containingToday = allSemesters.find((semester) => semester.startDate <= today && semester.endDate >= today);
		if (containingToday) {
			activeSemesterId = containingToday.id;
			await db.update(users).set({ activeSemesterId }).where(eq(users.id, currentUser.id)).run();
		}
	}

	const activeSemester = activeSemesterId ? semesterForUser(currentUser.id, activeSemesterId) : undefined;
	const courseRows = activeSemester
		? await db.select().from(courses).where(eq(courses.semesterId, activeSemester.id)).orderBy(courses.position).all()
		: [];
	const chapterRows = courseRows.length
		? await db.select().from(chapters).where(inArray(chapters.courseId, courseRows.map((course) => course.id))).orderBy(chapters.position).all()
		: [];
	const byCourse = new Map<string, typeof chapterRows>();
	for (const chapter of chapterRows) {
		const items = byCourse.get(chapter.courseId) ?? [];
		items.push(chapter);
		byCourse.set(chapter.courseId, items);
	}

	return {
		isAdmin: currentUser.role === 'admin',
		semesters: allSemesters,
		activeSemesterId,
		expandedCourseId: url.searchParams.get('courseId'),
		expandedChapterId: url.searchParams.get('chapterId'),
		activeSemester: activeSemester ?? null,
		phase: activeSemester ? getSemesterPhase(activeSemester, today) : null,
		temporalProgress: activeSemester ? semesterTimeProgress(activeSemester, today) : null,
		nextPhaseDate: activeSemester ? nextPhaseDate(activeSemester, getSemesterPhase(activeSemester, today), today) : null,
		daysUntilExams: activeSemester ? daysUntilExams(activeSemester, today) : null,
		today,
		courses: courseRows.map((course) => ({ ...course, chapters: byCourse.get(course.id) ?? [] }))
	};
};

export const actions: Actions = {
	createSemester: async ({ request, locals }) => {
		if (!locals.user) throw redirect(303, '/login');
		const currentUser = locals.user;
		const parsed = semesterInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
		const id = randomUUID();
		const now = timestamp();
		await db.transaction((tx) => {
			tx.insert(semesters).values({ id, userId: currentUser.id, ...parsed.data, isArchived: false, createdAt: now, updatedAt: now }).run();
			if (!currentUser.activeSemesterId) tx.update(users).set({ activeSemesterId: id }).where(eq(users.id, currentUser.id)).run();
		});
		throw redirect(303, '/');
	},

	updateSemester: async ({ request, locals }) => {
		if (!locals.user) throw redirect(303, '/login');
		const currentUser = locals.user;
		const form = formObject(await request.formData());
		const semesterId = form.semesterId;
		const parsed = semesterInput.safeParse(form);
		if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
		if (!semesterId || !semesterForUser(currentUser.id, semesterId)) {
			return fail(404, { error: 'Ce quadrimestre est introuvable.' });
		}
		await db.update(semesters)
			.set({ ...parsed.data, updatedAt: timestamp() })
			.where(eq(semesters.id, semesterId))
			.run();
		throw redirect(303, '/');
	},

	selectSemester: async ({ request, locals }) => {
		if (!locals.user) throw redirect(303, '/login');
		const form = formObject(await request.formData());
		const id = form.semesterId;
		if (!id || !semesterForUser(locals.user.id, id)) {
			return fail(404, { error: 'Ce quadrimestre est introuvable.' });
		}
		await db.update(users).set({ activeSemesterId: id }).where(eq(users.id, locals.user.id)).run();
		throw redirect(303, '/');
	},

	createCourse: async ({ request, locals }) => {
		if (!locals.user) throw redirect(303, '/login');
		const currentUser = locals.user;
		const form = formObject(await request.formData());
		const parsed = courseInput.safeParse(form);
		if (!parsed.success) return fail(400, { error: issueMessage(parsed.error), courseError: true, courseName: form.name ?? '' });
		if (parsed.data.semesterId !== currentUser.activeSemesterId || !semesterForUser(currentUser.id, parsed.data.semesterId)) {
			return fail(400, { error: 'Sélectionne un quadrimestre qui t’appartient avant d’y ajouter un cours.', courseError: true, courseName: parsed.data.name });
		}
		const next = await db.select({ value: sql<number>`coalesce(max(${courses.position}), -1) + 1` })
			.from(courses).where(eq(courses.semesterId, parsed.data.semesterId)).get();
		const now = timestamp();
		const courseId = randomUUID();
		await db.insert(courses).values({
			id: courseId,
			semesterId: parsed.data.semesterId,
			name: parsed.data.name,
			universityCode: parsed.data.universityCode,
			description: parsed.data.description,
			credits: parsed.data.credits,
			position: next?.value ?? 0,
			createdAt: now,
			updatedAt: now
		}).run();
		throw redirect(303, `/?courseId=${courseId}`);
	},

	updateCourse: async ({ request, locals }) => {
		if (!locals.user) throw redirect(303, '/login');
		const currentUser = locals.user;
		const parsed = courseUpdateInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
		const course = currentUser.activeSemesterId
			? courseForUser(currentUser.id, currentUser.activeSemesterId, parsed.data.courseId)
			: undefined;
		if (!course) return fail(404, { error: 'Ce cours est introuvable dans le quadrimestre sélectionné.' });
		await db.update(courses).set({
			name: parsed.data.name,
			universityCode: parsed.data.universityCode,
			description: parsed.data.description,
			credits: parsed.data.credits,
			updatedAt: timestamp()
		}).where(eq(courses.id, course.id)).run();
		throw redirect(303, `/?courseId=${course.id}`);
	},

	updateChapter: async ({ request, locals }) => {
		if (!locals.user) throw redirect(303, '/login');
		const currentUser = locals.user;
		const parsed = chapterUpdateInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
		const chapter = currentUser.activeSemesterId
			? chapterForUser(currentUser.id, currentUser.activeSemesterId, parsed.data.chapterId)
			: undefined;
		if (!chapter) return fail(404, { error: 'Ce chapitre est introuvable dans le quadrimestre sélectionné.' });
		await db.update(chapters).set({
			title: parsed.data.title,
			description: parsed.data.description,
			updatedAt: timestamp()
		}).where(eq(chapters.id, chapter.id)).run();
		throw redirect(303, `/?courseId=${chapter.courseId}&chapterId=${chapter.id}#chapter-${chapter.id}`);
	},

	createChapter: async ({ request, locals }) => {
		if (!locals.user) throw redirect(303, '/login');
		const currentUser = locals.user;
		const parsed = chapterInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
		const course = currentUser.activeSemesterId
			? courseForUser(currentUser.id, currentUser.activeSemesterId, parsed.data.courseId)
			: undefined;
		if (!course) return fail(404, { error: 'Ce cours est introuvable dans le quadrimestre sélectionné.' });
		const next = await db.select({ value: sql<number>`coalesce(max(${chapters.position}), -1) + 1` })
			.from(chapters).where(eq(chapters.courseId, course.id)).get();
		const now = timestamp();
		const chapterId = randomUUID();
		await db.insert(chapters).values({
			id: chapterId,
			courseId: course.id,
			title: parsed.data.title,
			description: parsed.data.description,
			position: next?.value ?? 0,
			createdAt: now,
			updatedAt: now
		}).run();
		throw redirect(303, `/?courseId=${course.id}#chapter-create-${course.id}`);
	},

	updateChapterAxis: async ({ request, locals }) => {
		if (!locals.user) throw redirect(303, '/login');
		const currentUser = locals.user;
		const parsed = chapterAxisInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
		const chapter = currentUser.activeSemesterId
			? chapterForUser(currentUser.id, currentUser.activeSemesterId, parsed.data.chapterId)
			: undefined;
		if (!chapter) return fail(404, { error: 'Ce chapitre est introuvable.' });

		const axis = parsed.data.axis;
		const currentStatus = chapter[`${axis}Status`];
		const currentDates = {
			startedOn: chapter[`${axis}StartedOn`],
			completedOn: chapter[`${axis}CompletedOn`]
		};
		const today = todayInTimeZone();
		const dates = updateAxisProgress(currentStatus, currentDates, parsed.data.status, {
			startedOn: parsed.data.startedOn,
			completedOn: parsed.data.completedOn
		}, today);
		const dateError = validateAxisDates(dates, today);
		if (dateError === 'future') {
			return fail(400, { error: 'Les dates de progression ne peuvent pas être futures.' });
		}
		if (dateError === 'order') {
			return fail(400, { error: 'La date de début doit précéder ou égaler la date de fin.' });
		}

		const columns = {
			seen: ['seen_status', 'seen_started_on', 'seen_completed_on'],
			notes: ['notes_status', 'notes_started_on', 'notes_completed_on'],
			study: ['study_status', 'study_started_on', 'study_completed_on']
		} as const;
		const [statusColumn, startedColumn, completedColumn] = columns[axis];
		sqlite.prepare(`UPDATE chapters SET ${statusColumn} = ?, ${startedColumn} = ?, ${completedColumn} = ?, updated_at = ? WHERE id = ?`)
			.run(parsed.data.status, dates.startedOn, dates.completedOn, timestamp(), chapter.id);
		throw redirect(303, `/?courseId=${chapter.courseId}&chapterId=${chapter.id}#chapter-${chapter.id}`);
	},

	logout: async ({ cookies }) => {
		const token = cookies.get(SESSION_COOKIE);
		if (token) await db.delete(sessions).where(eq(sessions.tokenHash, hashSessionToken(token))).run();
		cookies.delete(SESSION_COOKIE, { path: '/' });
		throw redirect(303, '/login');
	}
};
