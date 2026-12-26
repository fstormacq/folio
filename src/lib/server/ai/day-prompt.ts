/**
 * Prompt of the daily suggestion. Measured on ministral-3:3b and qwen3.5:2b (tests/eval): asked to
 * explain their choice, they state false things ("déjà commencé", "tu as étudié ce matin"). So the
 * model only picks and orders tasks; the code writes the reasons and keeps the day realistic.
 */
import { z } from 'zod';
import { MAX_TASKS, selectByRules, type DayCandidate, type DayOptions } from '$lib/server/domain/daily-plan';
import type { StudyPace } from '$lib/server/domain/study-plan';
import { bullets, inDays, num, plural } from './prompts';

/**
 * Why a task is there today, written by the code: always true, and shown as is without the model.
 * `first`: this course has the nearest exam among those left to study.
 */
export function taskReason(candidate: DayCandidate, pace: StudyPace, first: boolean): string {
	const { plan, chapter, kind } = candidate;
	const when = plan.examDateIsEstimated ? null : relative(plan.daysLeft);
	if (kind === 'revise') {
		if (plan.daysLeft === 1) return 'Ton examen est demain : relis l’essentiel, sans commencer de nouveau chapitre.';
		if (candidate.required) return `Ton examen est ${when} : ces jours sont réservés à la révision.`;
		return `Tout est étudié : une révision légère garde la matière fraîche, l’examen est ${when}.`;
	}
	if (kind === 'notes') return 'Vu en cours, mais sans notes prêtes : les avoir te fera gagner du temps à l’étude.';
	const days = pace.perDay ? Math.round(candidate.weight / pace.perDay) : 0;
	if (chapter?.studyStatus === 'in_progress') {
		return days >= 2 ? 'Tu l’as déjà commencé et c’est un gros chapitre : avance d’une partie aujourd’hui.' : 'Tu l’as déjà commencé : termine-le avant d’en ouvrir un autre.';
	}
	const big = days >= 2 ? ` C’est un gros chapitre, compte environ ${days} jours.` : '';
	if (!when) return `La date de l’examen n’est pas fixée : avance ce cours sans urgence.${big}`;
	if (plan.status === 'behind') return `L’examen est ${when} et ce cours a pris du retard : c’est le moment d’avancer.${big}`;
	if (first) return `C’est ton examen le plus proche, ${when}${plan.status === 'ahead' ? ', et tu es en avance : continue comme ça' : ''}.${big}`;
	return `L’examen est ${when} : avancer ce cours maintenant allège la suite.${big}`;
}

const relative = (days: number) => (days === 1 ? 'demain' : `dans ${days} jours`);

const effortWords: Record<string, string> = { '0.5': 'facile', '0.75': 'plutôt facile', '1.5': 'dense', '2': 'très dense' };

function situation({ plan }: DayCandidate): string | null {
	if (plan.remaining === 0) return 'Toute la matière de ce cours est étudiée.';
	switch (plan.status) {
		case 'ahead': return 'Ce cours est en avance.';
		case 'on_track': return 'Ce cours est à temps, sans grande marge.';
		case 'behind': return 'Ce cours est en retard : au rythme actuel, il ne sera pas fini à temps.';
		case 'watch': return 'Ce cours est à surveiller.';
		default: return plan.studied === 0 ? 'Aucun chapitre de ce cours n’est encore étudié.' : null;
	}
}

/** What the task is, as an instruction to the student. */
export function taskLabel(kind: DayCandidate['kind'], courseName: string, chapterTitle: string | null, started = false): string {
	if (kind === 'revise') return `Réviser ${courseName}`;
	if (kind === 'notes') return `Mettre au propre les notes de « ${chapterTitle} »`;
	return `${started ? 'Terminer' : 'Étudier'} « ${chapterTitle} »`;
}

function candidateFacts(candidate: DayCandidate, pace: StudyPace): string[] {
	const { plan, chapter, kind } = candidate;
	const facts = [plan.examDateIsEstimated ? 'La date de l’examen n’est pas encore fixée.' : `L’examen est ${inDays(plan.daysLeft, plan.examDate)}.`];
	if (candidate.required) facts.push(plan.daysLeft === 1 ? 'C’est la veille de l’examen : révision obligatoire.' : 'Ce sont les jours réservés à la révision : obligatoire.');
	const state = situation(candidate);
	if (state) facts.push(state);
	if (kind === 'study' && chapter) {
		if (chapter.studyStatus === 'in_progress') facts.push('Ce chapitre est déjà commencé.');
		if (chapter.pages !== null) facts.push(`Il fait ${plural(chapter.pages, 'page')}${effortWords[chapter.effort] ? `, matière ${effortWords[chapter.effort]}` : ''}.`);
		else if (effortWords[chapter.effort]) facts.push(`Matière ${effortWords[chapter.effort]}.`);
		const days = pace.perDay ? candidate.weight / pace.perDay : 0;
		if (days >= 1.5) facts.push(`Gros chapitre : environ ${num(Math.round(days))} jours à ton rythme.`);
		if (chapter.notesStatus !== 'done') facts.push('Ses notes ne sont pas encore prêtes.');
	}
	if (kind === 'notes') facts.push('Vu en cours, mais les notes ne sont pas prêtes.');
	return facts;
}

export type DayFacts = { tasks: { ref: string; label: string; course: string; required: boolean; facts: string[] }[]; maxStudy: number };

export function dayFacts(options: DayOptions, pace: StudyPace): DayFacts {
	return {
		tasks: options.candidates.map((item) => ({
			ref: item.ref,
			label: taskLabel(item.kind, item.courseName, item.chapter?.title ?? null, item.chapter?.studyStatus === 'in_progress'),
			course: item.courseName,
			required: item.required,
			facts: candidateFacts(item, pace)
		})),
		maxStudy: selectByRules(options).filter((item) => item.kind === 'study').length
	};
}

/** Only references of the list: the grammar of the reply rules out anything else. */
export function dayOutput(options: DayOptions) {
	const refs = options.candidates.map((item) => item.ref) as [string, ...string[]];
	return z.object({ tasks: z.array(z.enum(refs)).min(1).max(MAX_TASKS) });
}

export function dayPrompt(facts: DayFacts) {
	const required = facts.tasks.filter((task) => task.required).map((task) => task.ref);
	const optional = facts.maxStudy > 0 ? `- au plus ${facts.maxStudy} tâche${facts.maxStudy > 1 ? 's' : ''} « Étudier » ou « Terminer » en tout : la journée est alors pleine ;` : null;
	return {
		system: 'Tu organises la journée d’étude d’un·e étudiant·e en blocus. Tu choisis des tâches dans une liste, sans rien inventer. Réponds uniquement avec l’objet JSON demandé.',
		prompt: [
			'Tâches possibles aujourd’hui :',
			...facts.tasks.map((task) => `${task.ref} — ${task.label} (cours : ${task.course})\n${bullets(task.facts)}`),
			'',
			'Choisis les tâches les plus utiles, dans l’ordre où les faire.',
			'Règles :',
			...(required.length ? [`- commence par ${required.join(' puis ')} : c’est obligatoire ;`] : []),
			...(optional ? [optional] : []),
			'- un cours en retard ou un examen proche passe avant un cours en avance ;',
			'- un chapitre déjà commencé passe avant un nouveau chapitre du même cours ;',
			'- une tâche « Mettre au propre les notes » peut s’ajouter à la fin ;',
			'- chaque référence une seule fois.',
			'',
			'Réponds en JSON : { "tasks": ["référence", …] }'
		].join('\n'),
		maxTokens: 60
	};
}
