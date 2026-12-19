/**
 * Prompts for the local model. Pure: facts in, strings out.
 * The model only rewords facts computed by the domain code; it never computes numbers itself.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { ExamSession, SessionExam } from '$lib/server/domain/exam-session';
import type { CourseSummary, PlanStatus } from '$lib/types';

/** Bump when prompts or schemas change: every cached text is then regenerated. */
export const PROMPT_VERSION = 2;

const round1 = (value: number) => Math.round(value * 10) / 10;

const examStates: Record<SessionExam['state'], string> = {
	unscheduled: 'date pas encore fixée',
	upcoming: 'à venir',
	today: 'aujourd’hui',
	awaiting_result: 'passé, résultat attendu',
	passed: 'réussi',
	failed: 'raté, à repasser'
};

const planStates: Record<PlanStatus, string> = {
	empty: 'aucun chapitre encodé',
	done: 'toute la matière est étudiée',
	past: 'examen passé',
	exam_today: 'examen aujourd’hui',
	on_track: 'dans les temps au rythme actuel',
	behind: 'en retard au rythme actuel',
	no_pace: 'pas encore de rythme mesuré'
};

export type SessionFacts = ReturnType<typeof sessionFacts>;

/** Facts about the whole session. Upcoming exams get a short ref (E1, E2…) the model echoes back. */
export function sessionFacts(session: ExamSession, today: string) {
	const describe = (exam: SessionExam) => ({
		cours: exam.name,
		statut: examStates[exam.state],
		...(exam.credits !== null ? { credits: exam.credits } : {}),
		...(exam.examDate ? { date: exam.examDate } : {}),
		...(exam.daysLeft !== null && exam.daysLeft >= 0 ? { jours_restants: exam.daysLeft } : {}),
		...(exam.examGrade !== null ? { note_sur_20: exam.examGrade } : {}),
		...(exam.studyPercent !== null && exam.examGrade === null ? { pourcent_etudie: Math.round(exam.studyPercent) } : {}),
		...(exam.examGrade === null && exam.chaptersRemaining > 0 ? { chapitres_restants: exam.chaptersRemaining } : {}),
		...(exam.revisionDays !== null ? { jours_de_revision_avant: exam.revisionDays } : {})
	});
	return {
		aujourdhui: today,
		a_venir: session.upcoming.map((exam, index) => ({ ref: `E${index + 1}`, ...describe(exam) })),
		passes: session.past.map(describe),
		sans_date: session.unscheduled.map(describe),
		credits: { total: session.credits.total, valides: session.credits.acquired, rates: session.credits.failed, en_attente: session.credits.pending },
		...(session.average !== null ? { moyenne_sur_20: round1(session.average) } : {})
	};
}

/** Maps the refs used in the prompt back to course ids. */
export function sessionRefs(session: ExamSession): Map<string, string> {
	return new Map(session.upcoming.map((exam, index) => [`E${index + 1}`, exam.id]));
}

export type CourseFacts = ReturnType<typeof courseFacts>;

export function courseFacts(course: CourseSummary, today: string) {
	const { plan, progress } = course;
	return {
		aujourdhui: today,
		cours: course.name,
		...(course.credits !== null ? { credits: course.credits } : {}),
		date_examen: plan.examDate,
		...(plan.examDateIsEstimated ? { date_examen_estimee: true } : {}),
		jours_d_etude_restants: plan.daysLeft,
		chapitres: { total: plan.total, vus_en_cours: progress.seen.done, notes_pretes: progress.notes.done, etudies: plan.studied, restant_a_etudier: plan.remaining },
		...(plan.planIncomplete ? { tous_les_chapitres_ne_sont_pas_encore_encodes: true } : {}),
		rythme_recent_chapitres_par_jour: round1(plan.recentPace),
		...(plan.chaptersPerDay !== null ? { rythme_necessaire_chapitres_par_jour: round1(plan.chaptersPerDay) } : {}),
		...(plan.projectedFinish ? { fin_estimee_au_rythme_actuel: plan.projectedFinish } : {}),
		situation: planStates[plan.status],
		...(plan.notesBacklog > 0 ? { chapitres_vus_sans_notes: plan.notesBacklog } : {}),
		...(plan.studyBacklog > 0 ? { chapitres_vus_pas_encore_etudies: plan.studyBacklog } : {}),
		...(course.examGrade !== null ? { note_examen_sur_20: course.examGrade } : {})
	};
}

const STYLE = [
	'Tu es un coach d’étude bienveillant qui parle directement à un·e étudiant·e universitaire en Belgique (examens notés sur 20, réussite à 10/20).',
	'Écris en français et adresse-toi TOUJOURS directement à la personne en la tutoyant (« tu as étudié… », « ton examen… »).',
	'N’écris jamais à la troisième personne : pas de « l’étudiant », « l’étudiante », « il », « elle ». Ne mentionne jamais d’application, de site ni de nom de logiciel.',
	'Ton chaleureux, sincère et concret, sans emphase ni emojis.',
	'Utilise UNIQUEMENT les faits et chiffres fournis : n’invente aucun chiffre, aucune date, aucune durée en heures, aucun cours, et ne fais pas de calculs.',
	'Ne cite aucun chapitre par son numéro ou son titre : tu ne les connais pas.',
	'Ne minimise jamais un échec et ne culpabilise pas ; pas de conseils médicaux.',
	'Réponds uniquement avec l’objet JSON demandé.'
].join(' ');

// Small models sometimes slip back to the third person or name the app: such texts are rejected
// (the page then keeps its rule-based message) rather than shown.
const OFF_STYLE = /\bfolio\b|\bl['’]\s?étudiant|\bcet(te)? étudiant|\bl['’]utilisat(eur|rice)/i;
const text = (max: number) => z.string().trim().min(1).max(max).refine((value) => !OFF_STYLE.test(value), 'Texte hors consignes.');

export const sessionOutput = z.object({
	title: text(120),
	body: text(600),
	exams: z.array(z.object({ ref: z.string(), line: text(240) })).max(40)
});
export type SessionOutput = z.infer<typeof sessionOutput>;

export function sessionPrompt(facts: SessionFacts) {
	return {
		system: STYLE,
		prompt: [
			'Voici l’état de ma session d’examens (données, à ne pas recopier telles quelles) :',
			JSON.stringify(facts),
			'',
			'Écris :',
			'- "title" : un titre court (6 mots maximum) qui résume la session dans son ensemble ;',
			'- "body" : 1 à 2 phrases d’encouragement qui tiennent compte de TOUS les examens (réussis, ratés, à venir, en attente), pas seulement du prochain ;',
			'- "exams" : pour chaque examen de "a_venir", un objet { "ref", "line" } avec une phrase courte, personnalisée et actionnable pour cet examen.',
			'',
			'Exemple de ton attendu (contenu fictif) : « Tu as déjà validé une belle partie de ta session : garde ce cap pour les examens qui arrivent. »'
		].join('\n'),
		maxTokens: 240 + facts.a_venir.length * 90
	};
}

export const courseOutput = z.object({
	summary: text(500),
	nextStep: text(260)
});
export type CourseOutput = z.infer<typeof courseOutput>;

export function coursePrompt(facts: CourseFacts) {
	return {
		system: STYLE,
		prompt: [
			'Voici ma progression dans un cours (données, à ne pas recopier telles quelles) :',
			JSON.stringify(facts),
			'',
			'Écris :',
			'- "summary" : une analyse courte (2 phrases maximum) de mon avancement et de mon rythme, en me tutoyant ;',
			'- "nextStep" : une seule prochaine étape concrète pour les prochains jours, en me tutoyant.',
			'',
			'Exemple de ton attendu (contenu fictif) : « Tu as bien avancé ces derniers jours et tu restes dans les temps. » / « Étudie un nouveau chapitre demain pour garder ce rythme. »'
		].join('\n'),
		maxTokens: 360
	};
}

/** Stable cache key for a generation: changes with the facts, the model or the prompt version. */
export function inputHash(kind: string, model: string, facts: unknown): string {
	return createHash('sha256').update(JSON.stringify({ v: PROMPT_VERSION, kind, model, facts })).digest('hex');
}
