/**
 * Prompts for the local model. Pure: facts in, strings out.
 *
 * Small models (3B) misread raw numbers: they praise a "good pace" on a course never started,
 * or suggest studying a chapter already studied. So the code states the exact progress in plain
 * French ("constats", always true) and picks the advice to give ("conseil"); the model only
 * rewords them.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { PASS_GRADE, type ExamSession, type SessionExam } from '$lib/server/domain/exam-session';
import type { Chapter, CourseSummary } from '$lib/types';

/** Bump when prompts or schemas change: every cached text is then regenerated. */
export const PROMPT_VERSION = 8;

const numberFormat = new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
export const num = (value: number) => numberFormat.format(value);
const day = (iso: string) => dateFormat.format(new Date(`${iso}T00:00:00Z`));
export const plural = (count: number, one: string, many = `${one}s`) => `${num(count)} ${count === 1 ? one : many}`;
const grade = (value: number) => `${num(value)}/20`;
const agree = (count: number, word: string) => (count > 1 ? `${word}s` : word);

/** "environ 2 chapitres par jour" or, below one a day, "environ un chapitre tous les 3 jours". */
function perDay(chapters: number): string {
	if (chapters >= 0.95) return `environ ${plural(Math.round(chapters * 10) / 10, 'chapitre')} par jour`;
	return `environ un chapitre tous les ${Math.max(2, Math.round(1 / chapters))} jours`;
}

export function inDays(days: number, date: string): string {
	if (days === 0) return 'aujourd’hui';
	if (days === 1) return `demain (${day(date)})`;
	return `dans ${plural(days, 'jour')} (${day(date)})`;
}

/* ---------- Course analysis ---------- */

export type CourseFacts = ReturnType<typeof courseFacts>;

type ChapterRef = Pick<Chapter, 'title' | 'position' | 'studyStatus'>;

/** The chapter to study next: one already in progress, else the first not studied. */
function nextChapter(chapters: ChapterRef[]): ChapterRef | null {
	const ordered = [...chapters].sort((a, b) => a.position - b.position);
	return ordered.find((chapter) => chapter.studyStatus === 'in_progress') ?? ordered.find((chapter) => chapter.studyStatus !== 'done') ?? null;
}

export function courseFacts(course: CourseSummary, today: string, chapters: ChapterRef[] = []) {
	const { plan } = course;
	const constats: string[] = [];
	let conseil: string;
	const seen = course.progress.seen.done;
	const recent = plan.recentlyStudied;
	const inTime = plan.status === 'ahead' || plan.status === 'on_track';
	const next = nextChapter(chapters);
	const nextHint = next ? ` Ton prochain chapitre : « ${next.title} »${next.studyStatus === 'in_progress' ? ', que tu as déjà commencé' : ''}.` : '';

	// Without a date, the estimate (session start) stops meaning anything once reached; a grade proves the exam was sat.
	const estimateReached = plan.examDateIsEstimated && plan.daysLeft <= 0;
	const undated = estimateReached && course.examGrade === null;

	if (!undated && (estimateReached || plan.status === 'past' || plan.daysLeft < 0)) {
		constats.push('L’examen de ce cours est passé.');
		if (course.examGrade === null) {
			constats.push('Le résultat n’est pas encore connu.');
			conseil = 'Souffle un peu en attendant ton résultat : il n’y a rien à étudier pour ce cours maintenant.';
		} else if (course.examGrade >= PASS_GRADE) {
			constats.push(`Résultat : ${grade(course.examGrade)}, l’examen est réussi.`);
			conseil = 'Bravo pour cette réussite : ce cours est derrière toi, profite-en.';
		} else {
			constats.push(`Résultat : ${grade(course.examGrade)}, l’examen est à repasser.`);
			conseil = 'Ce n’est qu’une étape : tu pourras repasser ce cours. Commence par repérer les points à retravailler.';
		}
		return { aujourdhui: today, cours: course.name, constats, conseil };
	}

	constats.push(undated
		? 'La date de l’examen n’est pas encore fixée.'
		: `L’examen est ${inDays(plan.daysLeft, plan.examDate)}${plan.examDateIsEstimated ? ' (date estimée : elle n’est pas encore fixée)' : ''}.`);

	if (!undated && plan.daysLeft === 0) {
		constats.push(plan.remaining === 0 ? 'Toute la matière est étudiée.' : `${plural(plan.studied, 'chapitre')} ${agree(plan.studied, 'étudié')} sur ${plan.total}.`);
		conseil = 'Fais confiance au travail déjà fourni et relis calmement l’essentiel, sans attaquer de nouveau chapitre.';
	} else if (plan.remaining === 0) {
		constats.push(`Les ${plan.total} chapitres sont tous déjà étudiés.`);
		conseil = 'Tout est étudié : passe aux révisions (relis tes notes, refais des exercices ou d’anciens examens, revois les points difficiles).';
	} else if (plan.studied === 0) {
		constats.push(`Aucun chapitre n’est encore étudié (0 sur ${plan.total}).`);
		if (seen > 0) constats.push(`${plural(seen, 'chapitre')} déjà ${agree(seen, 'vu')} en cours.`);
		if (plan.chaptersPerDay !== null) constats.push(`Pour tout couvrir avant l’examen, il faudrait ${perDay(plan.chaptersPerDay)}.`);
		conseil = `Commence l’étude dès aujourd’hui par un premier chapitre.${nextHint}`;
	} else {
		constats.push(`${plural(plan.studied, 'chapitre')} ${agree(plan.studied, 'étudié')} sur ${plan.total}, il en reste ${plan.remaining} à étudier.`);
		if (recent === 0 && !inTime && !undated) {
			constats.push('Aucun chapitre de ce cours étudié ces 7 derniers jours.');
			if (plan.chaptersPerDay !== null) constats.push(`Pour finir avant l’examen, il faudrait ${perDay(plan.chaptersPerDay)}.`);
			conseil = next ? `Aujourd’hui, étudie ton prochain chapitre, « ${next.title} » : un seul suffit pour relancer la machine, inutile de culpabiliser.` : 'Aujourd’hui, étudie un chapitre : un seul suffit pour relancer la machine, inutile de culpabiliser.';
		} else if (undated) {
			if (recent > 0) constats.push(`${plural(recent, 'chapitre')} ${agree(recent, 'étudié')} ces 7 derniers jours.`);
			conseil = `${recent > 0 ? 'Garde ce rythme et fixe' : 'Fixe'} la date de ton examen pour planifier la suite.${nextHint}`;
		} else if (inTime) {
			if (recent > 0) constats.push(`${plural(recent, 'chapitre')} de ce cours ${agree(recent, 'étudié')} ces 7 derniers jours.`);
			constats.push(`À ton rythme actuel, tout sera étudié avant les révisions${plan.projectedFinish ? ` (vers ${day(plan.projectedFinish)})` : ''} : tu es ${plan.status === 'ahead' ? 'en avance' : 'à temps'}.`);
			conseil = `Garde ce rythme et réserve les derniers jours avant l’examen aux révisions.${nextHint}`;
		} else if (plan.status === 'measuring') {
			constats.push(`${plural(recent, 'chapitre')} de ce cours ${agree(recent, 'étudié')} ces 7 derniers jours.`);
			conseil = `Avance un chapitre à la fois.${nextHint}`;
		} else {
			constats.push(`${plural(recent, 'chapitre')} de ce cours ${agree(recent, 'étudié')} ces 7 derniers jours. À ton rythme actuel, la matière ne sera pas finie à temps pour réviser${plan.projectedFinish ? ` (fin estimée ${day(plan.projectedFinish)})` : ''}.`);
			if (plan.chaptersPerDay !== null) constats.push(`Pour finir à temps, il faudrait ${perDay(plan.chaptersPerDay)}.`);
			conseil = `Accélère un peu, sans culpabiliser : vise ${plan.chaptersPerDay !== null ? perDay(plan.chaptersPerDay) : 'un chapitre de plus par jour'}.${nextHint}`;
		}
	}
	if (plan.remaining > 0 && plan.notesBacklog > 0) {
		constats.push(`${plural(plan.notesBacklog, 'chapitre')} ${agree(plan.notesBacklog, 'vu')} en cours n’${plan.notesBacklog > 1 ? 'ont' : 'a'} pas encore de notes prêtes.`);
	}
	if (plan.planIncomplete) constats.push('Tous les chapitres prévus ne sont pas encore encodés.');
	return { aujourdhui: today, cours: course.name, constats, conseil };
}

/* ---------- Exam session ---------- */

function examConstats(exam: SessionExam): { constats: string[]; conseil: string } {
	const constats = [`Examen ${inDays(exam.daysLeft ?? 0, exam.examDate!)}.`];
	if (exam.state === 'today') return { constats, conseil: 'Bonne chance : fais confiance au travail que tu as fourni.' };
	const percent = exam.studyPercent === null ? null : Math.round(exam.studyPercent);
	const remaining = plural(exam.chaptersRemaining, 'chapitre');
	let conseil: string;
	if (percent === null) {
		constats.push('Aucun chapitre encodé pour ce cours.');
		conseil = 'Encode les chapitres de ce cours pour pouvoir planifier ton étude.';
	} else if (exam.chaptersRemaining === 0) {
		constats.push('Toute la matière est déjà étudiée.');
		conseil = 'Tout est étudié : consacre ce temps aux révisions (relis tes notes, refais des exercices).';
	} else if (percent === 0) {
		constats.push(`Étude pas encore commencée : ${remaining} à étudier.`);
		conseil = 'Commence par un premier chapitre dès que possible.';
	} else {
		constats.push(`${percent} % de la matière étudiée, ${remaining} encore à étudier.`);
		if (exam.planStatus === 'behind') {
			constats.push('Au rythme actuel, la matière ne sera pas finie à temps.');
			conseil = `Il te reste ${remaining} à étudier : accélère un peu sur ce cours.`;
		} else if (exam.planStatus === 'watch') {
			constats.push('À surveiller : au rythme actuel, la matière ne serait pas finie à temps.');
			conseil = `Il te reste ${remaining} à étudier : avance régulièrement sur ce cours.`;
		} else if (exam.planStatus === 'measuring') {
			conseil = `Avance un chapitre à la fois : il t’en reste ${num(exam.chaptersRemaining)} à étudier.`;
		} else if (exam.planStatus === 'on_track' || exam.planStatus === 'ahead') {
			constats.push('Au rythme actuel, la matière sera finie à temps.');
			conseil = `Garde ce rythme pour finir les ${remaining} restants.`;
		} else {
			constats.push('Aucun chapitre étudié ces derniers jours.');
			conseil = `Remets-toi à ce cours avec un chapitre aujourd’hui : il t’en reste ${num(exam.chaptersRemaining)} à étudier.`;
		}
	}
	if (exam.revisionDays !== null && exam.revisionDays > 0) constats.push(`${plural(exam.revisionDays, 'jour')} de travail juste avant cet examen.`);
	if (exam.revisionDays === 0) constats.push('Aucun jour de travail juste avant cet examen : il suit directement le précédent.');
	return { constats, conseil };
}

export type SessionFacts = ReturnType<typeof sessionFacts>;

/** Facts about the whole session. Upcoming exams get a short ref (E1, E2…) the model echoes back. */
export function sessionFacts(session: ExamSession, today: string) {
	const all = [...session.exams, ...session.unscheduled];
	const passed = all.filter((exam) => exam.state === 'passed');
	// A graded exam that is still upcoming was failed and rescheduled.
	const failed = all.filter((exam) => exam.state === 'failed' || (exam.state === 'upcoming' && exam.examGrade !== null));
	const awaiting = all.filter((exam) => exam.state === 'awaiting_result');
	const list = (exams: SessionExam[]) => exams.map((exam) => (exam.examGrade === null ? exam.name : `${exam.name} (${grade(exam.examGrade)})`)).join(', ');
	const bilan: string[] = [];

	if (passed.length) bilan.push(`Examens réussis : ${list(passed)}.`);
	if (passed.length && !failed.length) bilan.push('Aucun examen raté jusqu’ici.');
	if (failed.length) bilan.push(`Examens à repasser : ${list(failed)}.`);
	if (awaiting.length) bilan.push(`Résultat attendu pour : ${list(awaiting)}.`);
	if (!passed.length && !failed.length && !awaiting.length) bilan.push('Aucun examen passé pour l’instant : la session n’a pas encore commencé.');
	if (session.credits.total > 0 && (passed.length || failed.length)) bilan.push(`Crédits validés : ${num(session.credits.acquired)} sur ${num(session.credits.total)}.`);
	if (session.average !== null) bilan.push(`Moyenne actuelle : ${grade(Math.round(session.average * 10) / 10)}.`);
	if (session.upcoming.length) bilan.push(`Examens encore à passer : ${session.upcoming.length}. Le prochain : ${session.upcoming[0].name}.`);
	else if (!awaiting.length && !session.unscheduled.length) bilan.push('Plus aucun examen à passer : la session est terminée.');
	if (session.unscheduled.length) bilan.push(`Date pas encore fixée pour : ${list(session.unscheduled)}.`);

	const next = session.upcoming[0];
	const nextWhen = next ? `${next.name} ${inDays(next.daysLeft ?? 0, next.examDate!)}` : '';
	// The main message is already written to the student: the model may reword it or copy it as is.
	let message: string;
	if (!session.upcoming.length && !awaiting.length && !session.unscheduled.length && (passed.length || failed.length)) {
		message = failed.length
			? `Ta session est terminée avec ${num(session.credits.acquired)} crédits validés. ${failed.map((exam) => exam.name).join(', ')} se repassera en seconde session : ce n’est qu’une étape.`
			: 'Ta session est terminée et tu as tout réussi : bravo, tu peux souffler.';
	} else if (!session.upcoming.length && awaiting.length) {
		message = 'Tes examens sont passés : souffle un peu en attendant tes résultats.';
	} else if (!passed.length && !failed.length && !awaiting.length) {
		message = next
			? `Ta session commence bientôt : ${session.upcoming.length} examen${session.upcoming.length > 1 ? 's' : ''} t’attend${session.upcoming.length > 1 ? 'ent' : ''}, le premier est ${nextWhen}. Avance sereinement, un cours à la fois.`
			: 'Fixe les dates de tes examens pour organiser ta session.';
	} else {
		const done = passed.length ? `Tu as déjà réussi ${passed.map((exam) => exam.name).join(', ')}.` : 'Tu as déjà passé une partie de ta session.';
		const support = failed.length ? ` ${failed.map((exam) => exam.name).join(', ')} se repassera : ce n’est qu’une étape.` : '';
		message = `${done}${support}${next ? ` Prochain objectif : ${nextWhen}.` : ''}`;
	}

	return {
		aujourdhui: today,
		bilan,
		message,
		titre: session.message.title,
		a_venir: session.upcoming.map((exam, index) => ({ ref: `E${index + 1}`, cours: exam.name, ...examConstats(exam) }))
	};
}

/** Maps the refs used in the prompt back to course ids. */
export function sessionRefs(session: ExamSession): Map<string, string> {
	return new Map(session.upcoming.map((exam, index) => [`E${index + 1}`, exam.id]));
}

/* ---------- Prompts and output schemas ---------- */

const STYLE = [
	'Tu es un coach d’étude bienveillant qui parle directement à un·e étudiant·e universitaire en Belgique (examens sur 20, réussite à 10/20).',
	'Écris en français et adresse-toi TOUJOURS directement à la personne en la tutoyant (« tu as étudié… », « ton examen… »).',
	'Jamais de vouvoiement (« vous »), jamais de « nous », jamais de troisième personne (« l’étudiant », « il », « elle ») ; ne mentionne aucune application.',
	'Ta seule tâche : reformuler les faits et le conseil fournis. N’ajoute RIEN qui n’y figure pas : aucun chiffre, aucune date, aucune durée, aucun chapitre, aucune difficulté, aucun congé.',
	'Ton chaleureux, sincère et concret, sans emphase ni emojis. Ne minimise jamais un échec et ne culpabilise pas.',
	'Réponds uniquement avec l’objet JSON demandé.'
].join(' ');

// Small models sometimes slip back to the third person, to "vous" or "nous", or name the app: such texts are rejected
// (the page then keeps its rule-based message) rather than shown.
const OFF_STYLE = /\bfolio\b|\bl['’]\s?étudiant|\bcet(te)? étudiant|\bl['’]utilisat(eur|rice)|\bvous\b|\bvos\b|\bvotre\b|\bnous\b|\b(reprenons|commençons|commencons|continuons|étudions|travaillons|allons)\b/i;
const text = (max: number) => z.string().trim().min(1).max(max).refine((value) => !OFF_STYLE.test(value), 'Texte hors consignes.');

export const bullets = (lines: string[]) => lines.map((line) => `- ${line}`).join('\n');

export const sessionOutput = z.object({
	title: text(120),
	body: text(600),
	exams: z.array(z.object({ ref: z.string(), line: text(240) })).max(40)
});
export type SessionOutput = z.infer<typeof sessionOutput>;

export function sessionPrompt(facts: SessionFacts) {
	const exams = facts.a_venir.map((exam) => [`${exam.ref} — ${exam.cours} :`, bullets(exam.constats), `Conseil à me donner : ${exam.conseil}`].join('\n'));
	return {
		system: STYLE,
		prompt: [
			'Bilan de ma session d’examens (faits vrais, n’ajoute rien) :',
			bullets(facts.bilan),
			`Message principal (à reformuler ou reprendre tel quel) : ${facts.message}`,
			`Idée de titre : ${facts.titre}`,
			...(exams.length ? ['', 'Mes examens à venir :', ...exams] : []),
			'',
			'Réponds en JSON :',
			'- "title" : un titre de 6 mots maximum, inspiré de l’idée de titre ;',
			'- "body" : 1 à 2 phrases qui reprennent le message principal, en me tutoyant, sans rien inventer ;',
			exams.length
				? '- "exams" : pour CHAQUE examen à venir, { "ref": sa référence (E1, E2…), "line": une phrase courte qui reformule son conseil, en me tutoyant }.'
				: '- "exams" : une liste vide [].'
		].join('\n'),
		maxTokens: 240 + facts.a_venir.length * 90
	};
}

/**
 * The wink is the only free text: a bad one is dropped, it never costs the analysis.
 * No digits at all, so it cannot state a wrong number.
 */
const aside = z.string().transform((value) => {
	const parsed = text(140).safeParse(value);
	return parsed.success && !/\d/.test(parsed.data) ? parsed.data : undefined;
});

export const courseOutput = z.object({
	summary: text(500),
	nextStep: text(260),
	aside: aside.optional()
});
export type CourseOutput = z.infer<typeof courseOutput>;

export function coursePrompt(facts: CourseFacts) {
	return {
		system: STYLE,
		prompt: [
			`Mon cours « ${facts.cours} » (faits vrais, n’ajoute rien) :`,
			bullets(facts.constats),
			`Conseil à me donner : ${facts.conseil}`,
			'',
			'Réponds en JSON :',
			'- "summary" : 1 à 2 phrases qui reformulent ces faits, en me tutoyant ;',
			'- "nextStep" : une phrase qui reformule ce conseil, en me tutoyant ;',
			'- "aside" : un clin d’œil complice de 12 mots maximum, au ton léger, sur ce cours ou sur la vie étudiante (blocus, kot, guindailles, séries), qui me tutoie. Exception à la consigne de reformulation : ici seulement, tu peux plaisanter, mais sans chiffre, sans fait inventé, sans moquerie ni culpabilisation.'
		].join('\n'),
		maxTokens: 360
	};
}

/** Stable cache key for a generation: changes with the facts, the model or the prompt version. */
export function inputHash(kind: string, model: string, facts: unknown): string {
	return createHash('sha256').update(JSON.stringify({ v: PROMPT_VERSION, kind, model, facts })).digest('hex');
}
