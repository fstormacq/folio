import { fail, type Action } from '@sveltejs/kit';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { parseChapterLine } from '$lib/chapter-weight';
import { db } from '$lib/server/db';
import { chapters } from '$lib/server/db/schema';
import { updateAxisProgress, validateAxisDates, type AxisDates } from '$lib/server/domain/chapter-progress';
import { todayInTimeZone } from '$lib/server/domain/semester';
import { ownedChapter, ownedChapters, ownedCourse } from '$lib/server/services/ownership';
import {
	axes,
	chapterAxisInput,
	chapterBulkDeleteInput,
	chapterBulkInput,
	chapterInput,
	chapterMoveInput,
	chapterProgressInput,
	chaptersBulkInput,
	chapterUpdateInput,
	chapterWeightsInput,
	formObject,
	formObjectWithArrays,
	idInput,
	issueMessage,
	type Axis,
	type ProgressState
} from '$lib/server/validation';
import { requireUser, timestamp } from './common';

type ChapterRow = typeof chapters.$inferSelect;
type ChapterPatch = Partial<typeof chapters.$inferInsert>;

const dateErrors = {
	future: 'Les dates de progression ne peuvent pas être futures.',
	order: 'La date de début doit précéder ou égaler la date de fin.'
} as const;

function currentAxis(chapter: ChapterRow, axis: Axis) {
	return {
		status: chapter[`${axis}Status`] as ProgressState,
		dates: { startedOn: chapter[`${axis}StartedOn`], completedOn: chapter[`${axis}CompletedOn`] } as AxisDates
	};
}

/** Computes the stored columns for one axis, or an error message. */
function axisPatch(chapter: ChapterRow, axis: Axis, status: ProgressState, submitted: AxisDates, today: string): ChapterPatch | string {
	const current = currentAxis(chapter, axis);
	const dates = updateAxisProgress(current.status, current.dates, status, submitted, today);
	const error = validateAxisDates(dates, today);
	if (error) return dateErrors[error];
	return { [`${axis}Status`]: status, [`${axis}StartedOn`]: dates.startedOn, [`${axis}CompletedOn`]: dates.completedOn };
}

/** Marks an axis done, keeping existing dates. */
function donePatch(chapter: ChapterRow, axis: Axis, today: string): ChapterPatch {
	const current = currentAxis(chapter, axis);
	if (current.status === 'done') return {};
	const dates = updateAxisProgress(current.status, current.dates, 'done', { startedOn: current.dates.startedOn, completedOn: null }, today);
	return { [`${axis}Status`]: 'done', [`${axis}StartedOn`]: dates.startedOn, [`${axis}CompletedOn`]: dates.completedOn };
}

async function nextPosition(courseId: string) {
	const next = await db.select({ value: sql<number>`coalesce(max(${chapters.position}), -1) + 1` })
		.from(chapters).where(eq(chapters.courseId, courseId)).get();
	return next?.value ?? 0;
}

export const createChapter: Action = async (event) => {
	const user = requireUser(event);
	const form = formObject(await event.request.formData());
	const parsed = chapterInput.safeParse(form);
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error), chapterTitle: form.title ?? '' });
	if (!ownedCourse(user.id, parsed.data.courseId)) return fail(404, { error: 'Ce cours est introuvable.' });
	const now = timestamp();
	await db.insert(chapters).values({
		id: randomUUID(),
		courseId: parsed.data.courseId,
		...parseChapterLine(parsed.data.title),
		description: parsed.data.description,
		position: await nextPosition(parsed.data.courseId),
		createdAt: now,
		updatedAt: now
	}).run();
	return { ok: true, message: 'Chapitre ajouté' };
};

export const createChapters: Action = async (event) => {
	const user = requireUser(event);
	const parsed = chaptersBulkInput.safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	if (!ownedCourse(user.id, parsed.data.courseId)) return fail(404, { error: 'Ce cours est introuvable.' });
	const now = timestamp();
	const start = await nextPosition(parsed.data.courseId);
	db.transaction((tx) => {
		parsed.data.titles.forEach((line, index) => {
			tx.insert(chapters).values({ id: randomUUID(), courseId: parsed.data.courseId, ...parseChapterLine(line), position: start + index, createdAt: now, updatedAt: now }).run();
		});
	});
	const count = parsed.data.titles.length;
	return { ok: true, message: `${count} chapitre${count > 1 ? 's' : ''} ajouté${count > 1 ? 's' : ''}` };
};

export const updateChapter: Action = async (event) => {
	const user = requireUser(event);
	const parsed = chapterUpdateInput.safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const chapter = ownedChapter(user.id, parsed.data.chapterId);
	if (!chapter) return fail(404, { error: 'Ce chapitre est introuvable.' });
	await db.update(chapters).set({ title: parsed.data.title, description: parsed.data.description, pages: parsed.data.pages, effort: parsed.data.effort, updatedAt: timestamp() })
		.where(eq(chapters.id, chapter.id)).run();
	return { ok: true, message: 'Chapitre enregistré' };
};

/** Pages and effort of several chapters at once. */
export const updateChapterWeights: Action = async (event) => {
	const user = requireUser(event);
	const parsed = chapterWeightsInput.safeParse(formObjectWithArrays(await event.request.formData(), ['chapterIds', 'pages', 'efforts']));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const { chapterIds, pages, efforts } = parsed.data;
	if (new Set(chapterIds).size !== chapterIds.length) return fail(400, { error: 'Demande invalide.' });
	if (ownedChapters(user.id, chapterIds).length !== chapterIds.length) return fail(404, { error: 'Certains chapitres sont introuvables.' });
	const now = timestamp();
	db.transaction((tx) => {
		chapterIds.forEach((id, index) => tx.update(chapters).set({ pages: pages[index], effort: efforts[index], updatedAt: now }).where(eq(chapters.id, id)).run());
	});
	return { ok: true, message: 'Pages et effort enregistrés' };
};

/** One tap on an axis chip: changes a single axis, dates are filled automatically. */
export const updateChapterAxis: Action = async (event) => {
	const user = requireUser(event);
	const parsed = chapterAxisInput.safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const chapter = ownedChapter(user.id, parsed.data.chapterId);
	if (!chapter) return fail(404, { error: 'Ce chapitre est introuvable.' });
	const { axis, status } = parsed.data;
	const current = currentAxis(chapter, axis);
	const submitted = {
		startedOn: parsed.data.startedOn === undefined ? current.dates.startedOn : parsed.data.startedOn,
		completedOn: parsed.data.completedOn === undefined ? (status === 'done' ? current.dates.completedOn : null) : parsed.data.completedOn
	};
	const patch = axisPatch(chapter, axis, status, submitted, todayInTimeZone());
	if (typeof patch === 'string') return fail(400, { error: patch });
	await db.update(chapters).set({ ...patch, updatedAt: timestamp() }).where(eq(chapters.id, chapter.id)).run();
	return { ok: true };
};

/** The detail sheet: all three axes saved with a single validation. */
export const updateChapterProgress: Action = async (event) => {
	const user = requireUser(event);
	const parsed = chapterProgressInput.safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const chapter = ownedChapter(user.id, parsed.data.chapterId);
	if (!chapter) return fail(404, { error: 'Ce chapitre est introuvable.' });
	const today = todayInTimeZone();
	let patch: ChapterPatch = {};
	for (const axis of axes) {
		const result = axisPatch(chapter, axis, parsed.data[`${axis}Status`], {
			startedOn: parsed.data[`${axis}StartedOn`],
			completedOn: parsed.data[`${axis}CompletedOn`]
		}, today);
		if (typeof result === 'string') return fail(400, { error: result });
		patch = { ...patch, ...result };
	}
	await db.update(chapters).set({ ...patch, updatedAt: timestamp() }).where(eq(chapters.id, chapter.id)).run();
	return { ok: true, message: 'Progression enregistrée' };
};

/** "Tout terminé": the three axes done in one gesture. */
export const completeChapter: Action = async (event) => {
	const user = requireUser(event);
	const parsed = idInput('chapterId').safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const chapter = ownedChapter(user.id, parsed.data.chapterId as string);
	if (!chapter) return fail(404, { error: 'Ce chapitre est introuvable.' });
	const today = todayInTimeZone();
	const patch = Object.assign({}, ...axes.map((axis) => donePatch(chapter, axis, today))) as ChapterPatch;
	await db.update(chapters).set({ ...patch, updatedAt: timestamp() }).where(eq(chapters.id, chapter.id)).run();
	return { ok: true, message: 'Chapitre terminé' };
};

export const bulkCompleteChapters: Action = async (event) => {
	const user = requireUser(event);
	const parsed = chapterBulkInput.safeParse(formObjectWithArrays(await event.request.formData(), ['chapterIds']));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const ids = [...new Set(parsed.data.chapterIds)];
	const owned = ownedChapters(user.id, ids);
	if (owned.length !== ids.length) return fail(404, { error: 'Certains chapitres sont introuvables.' });
	const targets: readonly Axis[] = parsed.data.target === 'all' ? axes : [parsed.data.target];
	const today = todayInTimeZone();
	const now = timestamp();
	db.transaction((tx) => {
		for (const chapter of owned) {
			const patch = Object.assign({}, ...targets.map((axis) => donePatch(chapter, axis, today))) as ChapterPatch;
			if (Object.keys(patch).length) tx.update(chapters).set({ ...patch, updatedAt: now }).where(eq(chapters.id, chapter.id)).run();
		}
	});
	return { ok: true, message: `${owned.length} chapitre${owned.length > 1 ? 's' : ''} mis à jour` };
};

export const moveChapter: Action = async (event) => {
	const user = requireUser(event);
	const parsed = chapterMoveInput.safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const chapter = ownedChapter(user.id, parsed.data.chapterId);
	if (!chapter) return fail(404, { error: 'Ce chapitre est introuvable.' });
	const siblings = await db.select({ id: chapters.id }).from(chapters)
		.where(eq(chapters.courseId, chapter.courseId)).orderBy(asc(chapters.position), asc(chapters.createdAt)).all();
	const index = siblings.findIndex((item) => item.id === chapter.id);
	const target = parsed.data.direction === 'up' ? index - 1 : index + 1;
	if (target < 0 || target >= siblings.length) return { ok: true };
	[siblings[index], siblings[target]] = [siblings[target], siblings[index]];
	const now = timestamp();
	db.transaction((tx) => {
		siblings.forEach((item, position) => tx.update(chapters).set({ position, updatedAt: now }).where(eq(chapters.id, item.id)).run());
	});
	return { ok: true };
};

export const deleteChapter: Action = async (event) => {
	const user = requireUser(event);
	const parsed = idInput('chapterId').safeParse(formObject(await event.request.formData()));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const chapter = ownedChapter(user.id, parsed.data.chapterId as string);
	if (!chapter) return fail(404, { error: 'Ce chapitre est introuvable.' });
	await db.delete(chapters).where(eq(chapters.id, chapter.id)).run();
	return { ok: true, message: 'Chapitre supprimé' };
};

export const deleteChapters: Action = async (event) => {
	const user = requireUser(event);
	const parsed = chapterBulkDeleteInput.safeParse(formObjectWithArrays(await event.request.formData(), ['chapterIds']));
	if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
	const ids = [...new Set(parsed.data.chapterIds)];
	const owned = ownedChapters(user.id, ids);
	if (owned.length !== ids.length) return fail(404, { error: 'Certains chapitres sont introuvables.' });
	await db.delete(chapters).where(inArray(chapters.id, ids)).run();
	return { ok: true, message: `${ids.length} chapitre${ids.length > 1 ? 's' : ''} supprimé${ids.length > 1 ? 's' : ''}` };
};
