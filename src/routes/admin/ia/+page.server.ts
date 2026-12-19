import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { requireAdmin } from '$lib/server/auth/admin';
import { chatJson, listModels, ollamaUrl, pullStatus, startPull } from '$lib/server/ai/ollama';
import { courseFacts, courseOutput, coursePrompt, sessionFacts, sessionOutput, sessionPrompt } from '$lib/server/ai/prompts';
import { examSession } from '$lib/server/domain/exam-session';
import { planCourse } from '$lib/server/domain/study-plan';
import { todayInTimeZone } from '$lib/server/domain/semester';
import { defaultModel, getAiSettings, saveAiSettings } from '$lib/server/services/ai-settings';
import { clearInsights, insightCount } from '$lib/server/services/insights';
import { aiPullInput, aiSettingsInput, aiTestInput, formObject, issueMessage } from '$lib/server/validation';
import type { CourseSummary } from '$lib/types';

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals.user);
	const url = ollamaUrl();
	const models = url ? await listModels() : null;
	return {
		configured: url !== null,
		url,
		reachable: models !== null,
		models: models ?? [],
		defaultModel: defaultModel(),
		settings: getAiSettings(),
		pull: pullStatus(),
		cachedCount: insightCount()
	};
};

const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Fictional data, so that a test never sends anyone's real courses. */
function sample(feature: 'sessionMessages' | 'courseAnalysis', today: string) {
	if (feature === 'sessionMessages') {
		const session = examSession([
			{ id: 'a', name: 'Analyse I', credits: 5, examDate: addDays(today, -3), examTime: null, examGrade: 14, studyPercent: 100, chaptersRemaining: 0 },
			{ id: 'b', name: 'Chimie générale', credits: 6, examDate: addDays(today, 4), examTime: '08:30', examGrade: null, studyPercent: 62, chaptersRemaining: 5 },
			{ id: 'c', name: 'Histoire des sciences', credits: 3, examDate: addDays(today, 9), examTime: null, examGrade: null, studyPercent: 20, chaptersRemaining: 8 }
		], today);
		return async (model: string) => {
			const output = await chatJson({ model, ...sessionPrompt(sessionFacts(session, today)), schema: sessionOutput });
			return output && `${output.title}. ${output.body}`;
		};
	}
	const examDate = addDays(today, 10);
	const chapters = Array.from({ length: 12 }, (_, index) => ({
		seenStatus: 'done',
		notesStatus: index < 9 ? 'done' : 'not_started',
		studyStatus: index < 5 ? 'done' : 'not_started',
		studyCompletedOn: index < 5 ? addDays(today, -index - 1) : null
	}));
	const progress = (done: number) => ({ done, inProgress: 0, total: 12, percent: Math.round((done / 12) * 100) });
	const course: CourseSummary = {
		id: 'sample', name: 'Chimie générale', universityCode: null, description: null, credits: 6, examDate, examTime: null,
		expectedChapterCount: null, examGrade: null, chapterCount: 12,
		progress: { seen: progress(12), notes: progress(9), study: progress(5) },
		plan: planCourse({ chapters, expectedChapterCount: null, examDate, fallbackExamDate: examDate }, today)
	};
	return async (model: string) => {
		const output = await chatJson({ model, ...coursePrompt(courseFacts(course, today)), schema: courseOutput });
		return output && `${output.summary} ${output.nextStep}`;
	};
}

export const actions: Actions = {
	saveSettings: async ({ request, locals }) => {
		requireAdmin(locals.user);
		if (!ollamaUrl()) return fail(400, { error: 'Ollama n’est pas configuré sur ce serveur (OLLAMA_URL).' });
		const parsed = aiSettingsInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
		const current = getAiSettings();
		const installed = await listModels();
		const chosen = [parsed.data.sessionMessagesModel, parsed.data.courseAnalysisModel];
		// A model must be installed, unless it is unchanged (Ollama may be briefly unreachable).
		const known = (model: string | null, previous: string | null) => model === null || model === previous || installed?.some((item) => item.name === model);
		if (!known(chosen[0], current.sessionMessages.model) || !known(chosen[1], current.courseAnalysis.model)) {
			return fail(400, { error: 'Ce modèle n’est pas installé. Télécharge-le d’abord.' });
		}
		saveAiSettings({
			enabled: parsed.data.enabled,
			sessionMessages: { enabled: parsed.data.sessionMessagesEnabled, model: parsed.data.sessionMessagesModel },
			courseAnalysis: { enabled: parsed.data.courseAnalysisEnabled, model: parsed.data.courseAnalysisModel }
		});
		return { ok: true, message: 'Réglages enregistrés' };
	},

	pullModel: async ({ request, locals }) => {
		requireAdmin(locals.user);
		if (!ollamaUrl()) return fail(400, { error: 'Ollama n’est pas configuré sur ce serveur (OLLAMA_URL).' });
		const parsed = aiPullInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: issueMessage(parsed.error) });
		if (!startPull(parsed.data.name)) return fail(409, { error: 'Un téléchargement est déjà en cours.' });
		return { ok: true, message: `Téléchargement de ${parsed.data.name} lancé` };
	},

	clearCache: async ({ locals }) => {
		requireAdmin(locals.user);
		const removed = clearInsights();
		return { ok: true, message: removed ? `Cache vidé (${removed} texte${removed > 1 ? 's' : ''})` : 'Le cache était déjà vide' };
	},

	testModel: async ({ request, locals }) => {
		requireAdmin(locals.user);
		if (!ollamaUrl()) return fail(400, { error: 'Ollama n’est pas configuré sur ce serveur (OLLAMA_URL).' });
		const parsed = aiTestInput.safeParse(formObject(await request.formData()));
		if (!parsed.success) return fail(400, { error: 'Demande invalide.' });
		const settings = getAiSettings();
		// The test ignores the switches, so a model can be tried before turning the feature on.
		const model = settings[parsed.data.feature].model ?? defaultModel();
		if (!model) return fail(400, { error: 'Choisis d’abord un modèle.' });
		const started = Date.now();
		const text = await sample(parsed.data.feature, todayInTimeZone())(model);
		const seconds = Math.round((Date.now() - started) / 100) / 10;
		if (!text) return fail(502, { error: `Pas de réponse exploitable de ${model} après ${seconds} s. Vérifie que le modèle est installé.` });
		return { ok: true, message: `Réponse en ${seconds} s`, test: { feature: parsed.data.feature, model, seconds, text } };
	}
};
