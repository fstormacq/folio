import { z } from 'zod';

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
export const userActiveInput = z.object({ userId: z.string().min(1), active: z.enum(['true', 'false']) });
export const passwordResetInput = z.object({
	userId: z.string().min(1),
	password: z.string().min(8, 'Choisis un mot de passe d’au moins 8 caractères.').max(128)
});

export const courseInput = z.object({
	semesterId: z.string().uuid(),
	name: z.string().trim().min(1, 'Le nom du cours est obligatoire.').max(160),
	universityCode: z.string().trim().max(80).transform((value) => value || null),
	description: z.string().trim().max(2000).transform((value) => value || null),
	credits: z.union([z.literal(''), z.string().max(32).regex(/^\d+(\.\d+)?$/)]).transform((value) => (value ? Number(value) : null))
});

export const courseUpdateInput = courseInput.omit({ semesterId: true }).extend({ courseId: z.string().uuid() });

export const chapterInput = z.object({
	courseId: z.string().uuid(),
	title: z.string().trim().min(1, 'Le titre du chapitre est obligatoire.').max(200),
	description: z.string().trim().max(1000).transform((value) => value || null)
});

export const chapterUpdateInput = chapterInput.omit({ courseId: true }).extend({ chapterId: z.string().uuid() });

export const chapterAxisInput = z.object({
	chapterId: z.string().uuid(),
	axis: z.enum(['seen', 'notes', 'study']),
	status: z.enum(progressStates),
	startedOn: optionalCivilDate,
	completedOn: optionalCivilDate
});

export function formObject(form: FormData): Record<string, string> {
	return Object.fromEntries([...form.entries()].map(([key, value]) => [key, String(value)]));
}
