import { z } from 'zod';
import { effortChoices, MAX_PAGES } from '$lib/chapter-weight';

export const progressStates = ['not_started', 'in_progress', 'done'] as const;
export type ProgressState = (typeof progressStates)[number];

export const civilDate = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, 'Utilise une date valide.')
	.refine((value) => {
		const parsed = new Date(`${value}T00:00:00.000Z`);
		return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
	}, 'Utilise une date valide.');

export const optionalCivilDate = z.union([z.literal(''), civilDate]).transform((value) => value || null);
const optionalSemesterDate = optionalCivilDate.optional().transform((value) => value ?? null);

export const semesterInput = z
	.object({
		name: z.string().trim().min(1, 'Le nom du quadrimestre est obligatoire.').max(120),
		academicYear: z.string().trim().max(32).transform((value) => value || null),
		startDate: civilDate,
		preBlocusStartDate: optionalSemesterDate,
		preBlocusEndDate: optionalSemesterDate,
		breakDate: civilDate,
		examStartDate: civilDate,
		endDate: civilDate
	})
	.superRefine((value, context) => {
		if (value.startDate >= value.breakDate) {
			context.addIssue({ code: 'custom', path: ['breakDate'], message: 'Le début du blocus doit suivre le début du quadrimestre.' });
		}
		if (Boolean(value.preBlocusStartDate) !== Boolean(value.preBlocusEndDate)) {
			context.addIssue({ code: 'custom', path: [value.preBlocusStartDate ? 'preBlocusEndDate' : 'preBlocusStartDate'], message: 'Renseigne les deux dates du pré-blocus, ou laisse-les toutes les deux vides.' });
		}
		if (value.preBlocusStartDate && value.preBlocusEndDate) {
			if (value.preBlocusStartDate > value.preBlocusEndDate) {
				context.addIssue({ code: 'custom', path: ['preBlocusEndDate'], message: 'La fin du pré-blocus doit suivre son début.' });
			}
			if (value.preBlocusStartDate < value.startDate || value.preBlocusEndDate >= value.breakDate) {
				context.addIssue({ code: 'custom', path: ['preBlocusStartDate'], message: 'Le pré-blocus doit se situer dans le quadrimestre, avant le début du blocus.' });
			}
		}
		if (value.breakDate > value.examStartDate) {
			context.addIssue({ code: 'custom', path: ['examStartDate'], message: 'Les examens ne peuvent pas commencer avant le blocus.' });
		}
		if (value.examStartDate > value.endDate) {
			context.addIssue({ code: 'custom', path: ['endDate'], message: 'La fin du quadrimestre doit être le jour des examens ou après.' });
		}
	});

export const accountInput = z.object({
	username: z.string().trim().min(3, 'Le nom de connexion doit contenir au moins 3 caractères.').max(64),
	password: z.string().min(8, 'Choisis un mot de passe d’au moins 8 caractères.').max(128)
});

export const userInput = accountInput.extend({ role: z.enum(['admin', 'user']) });

export const userRoleInput = z.object({ userId: z.string().min(1), role: z.enum(['admin', 'user']) });
export const userDeleteInput = z.object({ userId: z.string().min(1) });
export const userActiveInput = z.object({ userId: z.string().min(1), active: z.enum(['true', 'false']) });
export const passwordResetInput = z.object({
	userId: z.string().min(1),
	password: z.string().min(8, 'Choisis un mot de passe d’au moins 8 caractères.').max(128)
});

const optionalText = (max: number) => z.string().trim().max(max).optional().transform((value) => value || null);
const optionalTime = z
	.union([z.literal(''), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Utilise une heure valide (HH:MM).')])
	.optional()
	.transform((value) => value || null);
const optionalCount = z
	.union([z.literal(''), z.string().regex(/^\d{1,3}$/, 'Indique un nombre entier de chapitres.')])
	.optional()
	.transform((value) => (value ? Number(value) : null))
	.refine((value) => value === null || (value >= 1 && value <= 500), 'Le nombre de chapitres prévu doit être compris entre 1 et 500.');

const courseFields = {
	name: z.string().trim().min(1, 'Le nom du cours est obligatoire.').max(160, 'Le nom du cours est trop long.'),
	universityCode: optionalText(80),
	description: optionalText(2000),
	credits: z
		.union([z.literal(''), z.string().max(32).regex(/^\d+([.,]\d+)?$/, 'Indique des crédits valides.')])
		.optional()
		.transform((value) => (value ? Number(value.replace(',', '.')) : null)),
	examDate: optionalCivilDate.optional().transform((value) => value ?? null),
	examTime: optionalTime,
	expectedChapterCount: optionalCount
};

export const courseInput = z.object({ semesterId: z.string().uuid(), ...courseFields });
export const courseUpdateInput = z.object({ courseId: z.string().uuid(), ...courseFields });

export const examGradeInput = z.object({
	courseId: z.string().uuid(),
	grade: z
		.union([z.literal(''), z.string().trim().regex(/^\d{1,2}([.,]\d{1,2})?$/, 'Indique une note sur 20, par exemple 13,5.')])
		.transform((value) => (value ? Number(value.replace(',', '.')) : null))
		.refine((value) => value === null || (value >= 0 && value <= 20), 'La note doit être comprise entre 0 et 20.')
});

export const MAX_BULK_LINES = 100;

/** Splits pasted text into clean lines: trims, drops bullets and empty lines. */
export function splitLines(value: string): string[] {
	return value
		.split(/\r?\n/)
		.map((line) => line.replace(/^\s*(?:[-–—•*·▪◦]\s+)/, '').trim())
		.filter((line) => line.length > 0);
}

const linesInput = (max: number, label: string) =>
	z
		.string()
		.max(MAX_BULK_LINES * (max + 2))
		.transform(splitLines)
		.refine((lines) => lines.length > 0, `Ajoute au moins un ${label}.`)
		.refine((lines) => lines.length <= MAX_BULK_LINES, `${MAX_BULK_LINES} lignes maximum à la fois.`)
		.refine((lines) => lines.every((line) => line.length <= max), `Chaque ${label} doit faire ${max} caractères maximum.`);

export const coursesBulkInput = z.object({ semesterId: z.string().uuid(), names: linesInput(160, 'cours') });

const chapterPages = z
	.union([z.literal(''), z.string().trim().regex(/^\d{1,4}$/, 'Indique un nombre entier de pages.')])
	.transform((value) => (value ? Number(value) : null))
	.refine((value) => value === null || (value >= 1 && value <= MAX_PAGES), `Le nombre de pages doit être compris entre 1 et ${MAX_PAGES}.`);
const chapterEffort = z
	.string()
	.transform((value) => Number(value.replace(',', '.')))
	.refine((value) => effortChoices.some((choice) => choice.value === value), 'Choisis un effort de la liste.');

export const chapterInput = z.object({
	courseId: z.string().uuid(),
	title: z.string().trim().min(1, 'Le titre du chapitre est obligatoire.').max(200),
	description: optionalText(1000)
});

export const chaptersBulkInput = z.object({ courseId: z.string().uuid(), titles: linesInput(200, 'chapitre') });

export const chapterUpdateInput = chapterInput.omit({ courseId: true }).extend({
	chapterId: z.string().uuid(),
	// Absent fields keep the stored values; empty pages clear them.
	pages: chapterPages.optional(),
	effort: chapterEffort.optional()
});

export const axes = ['seen', 'notes', 'study'] as const;
export type Axis = (typeof axes)[number];

export const chapterAxisInput = z.object({
	chapterId: z.string().uuid(),
	axis: z.enum(axes),
	status: z.enum(progressStates),
	// Absent fields keep the stored dates; an empty string clears them.
	startedOn: optionalCivilDate.optional(),
	completedOn: optionalCivilDate.optional()
});

export const chapterProgressInput = z.object({
	chapterId: z.string().uuid(),
	seenStatus: z.enum(progressStates),
	seenStartedOn: optionalCivilDate,
	seenCompletedOn: optionalCivilDate,
	notesStatus: z.enum(progressStates),
	notesStartedOn: optionalCivilDate,
	notesCompletedOn: optionalCivilDate,
	studyStatus: z.enum(progressStates),
	studyStartedOn: optionalCivilDate,
	studyCompletedOn: optionalCivilDate
});

export const idInput = (key: string) => z.object({ [key]: z.string().uuid() });

export const MAX_BULK_IDS = 500;
export const chapterBulkInput = z.object({
	chapterIds: z.array(z.string().uuid()).min(1, 'Sélectionne au moins un chapitre.').max(MAX_BULK_IDS),
	target: z.enum(['seen', 'notes', 'study', 'all'])
});
export const chapterBulkDeleteInput = z.object({
	chapterIds: z.array(z.string().uuid()).min(1, 'Sélectionne au moins un chapitre.').max(MAX_BULK_IDS)
});

/** Three parallel lists, one entry per chapter. */
export const chapterWeightsInput = z.object({
	chapterIds: z.array(z.string().uuid()).min(1, 'Ajoute d’abord des chapitres.').max(MAX_BULK_IDS),
	pages: z.array(chapterPages),
	efforts: z.array(chapterEffort)
}).refine((value) => value.pages.length === value.chapterIds.length && value.efforts.length === value.chapterIds.length, 'Demande invalide.');

export const chapterMoveInput = z.object({ chapterId: z.string().uuid(), direction: z.enum(['up', 'down']) });

const aiModelName = z.string().trim().max(200).regex(/^[a-z0-9][a-z0-9._\-/]*(:[a-z0-9._\-]+)?$/i, 'Nom de modèle invalide, par exemple qwen3.5:2b-q4_K_M.');
const checkbox = z.literal('on').optional().transform((value) => value === 'on');

export const aiSettingsInput = z.object({
	enabled: checkbox,
	keepAlive: z.enum(['0', '1m', '5m', '30m']).optional().default('1m'),
	sessionMessagesEnabled: checkbox,
	courseAnalysisEnabled: checkbox,
	dailyPlanEnabled: checkbox,
	// Empty: the default model (AI_MODEL).
	sessionMessagesModel: z.union([z.literal(''), aiModelName]).optional().transform((value) => value || null),
	courseAnalysisModel: z.union([z.literal(''), aiModelName]).optional().transform((value) => value || null),
	dailyPlanModel: z.union([z.literal(''), aiModelName]).optional().transform((value) => value || null)
});
export const aiPullInput = z.object({ name: aiModelName.min(1, 'Indique le nom du modèle.') });
// Checked against the installed models, so any name Ollama reports is accepted.
const installedModelName = z.string().trim().min(1).max(200);
export const aiTestInput = z.object({ feature: z.enum(['sessionMessages', 'courseAnalysis', 'dailyPlan']), model: installedModelName.optional() });
export const aiModelInput = z.object({ name: installedModelName });

export function formObject(form: FormData): Record<string, string> {
	return Object.fromEntries([...form.entries()].map(([key, value]) => [key, String(value)]));
}

/** Like formObject, but keeps every value of the given repeated keys as an array. */
export function formObjectWithArrays(form: FormData, arrayKeys: string[]): Record<string, string | string[]> {
	const result: Record<string, string | string[]> = formObject(form);
	for (const key of arrayKeys) result[key] = form.getAll(key).map(String);
	return result;
}

export const issueMessage = (error: { issues: { message: string }[] }) => error.issues[0]?.message ?? 'Vérifie les champs saisis.';
