/**
 * Exam session overview. Pure: `today` is passed in, no hidden clock.
 * Belgian grading: a course is passed (its credits acquired) at PASS_GRADE/20 or more.
 */
import { daysBetween, type PlanStatus } from './study-plan';

export const PASS_GRADE = 10;

export type ExamState = 'unscheduled' | 'upcoming' | 'today' | 'awaiting_result' | 'passed' | 'failed';

export type ExamCourse = {
	id: string;
	name: string;
	credits: number | null;
	examDate: string | null;
	examTime: string | null;
	examGrade: number | null;
	/** Share of the material studied, 0–100, null when the course has no chapters. */
	studyPercent: number | null;
	chaptersRemaining: number;
	/** Study-plan status of the course (pace), when known. */
	planStatus?: PlanStatus;
};

export type SessionExam = ExamCourse & {
	state: ExamState;
	/** Days from today to the exam (negative once past), null when unscheduled. */
	daysLeft: number | null;
	/** Revision days since the previous exam (or since today for the first upcoming one), exam day excluded. */
	revisionDays: number | null;
};

export type EncouragementTone = 'celebrate' | 'focus' | 'steady' | 'support';

export type ExamSession = {
	exams: SessionExam[];
	upcoming: SessionExam[];
	past: SessionExam[];
	unscheduled: SessionExam[];
	next: SessionExam | null;
	credits: { total: number; acquired: number; failed: number; pending: number };
	/** Credit-weighted average of graded exams (simple average when no credits are set). */
	average: number | null;
	gradedCount: number;
	message: { tone: EncouragementTone; title: string; body: string };
};

function stateOf(course: ExamCourse, today: string): ExamState {
	// A failed exam moved to a later date is to be sat again.
	if (course.examGrade !== null && course.examGrade < PASS_GRADE && course.examDate && course.examDate > today) return 'upcoming';
	if (course.examGrade !== null) return course.examGrade >= PASS_GRADE ? 'passed' : 'failed';
	if (!course.examDate) return 'unscheduled';
	if (course.examDate === today) return 'today';
	return course.examDate < today ? 'awaiting_result' : 'upcoming';
}

const credit = (course: ExamCourse) => course.credits ?? 0;
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const formatCredits = (value: number) => plural(Number.isInteger(value) ? value : Number(value.toFixed(1)), 'crédit');

export function examSession(courses: ExamCourse[], today: string): ExamSession {
	const dated = courses
		.filter((course) => course.examDate)
		.sort((a, b) => a.examDate!.localeCompare(b.examDate!) || (a.examTime ?? '').localeCompare(b.examTime ?? '') || a.name.localeCompare(b.name));

	let previous: string | null = null;
	const exams: SessionExam[] = dated.map((course) => {
		const state = stateOf(course, today);
		const daysLeft = daysBetween(today, course.examDate!);
		let revisionDays: number | null = null;
		if (daysLeft > 0) {
			// From the day after the previous exam (or from today) up to the day before this one.
			const afterPrevious = previous !== null && previous >= today;
			revisionDays = Math.max(0, daysBetween(afterPrevious ? previous! : today, course.examDate!) - (afterPrevious ? 1 : 0));
		}
		previous = course.examDate!;
		return { ...course, state, daysLeft, revisionDays };
	});
	const unscheduled: SessionExam[] = courses
		.filter((course) => !course.examDate)
		.map((course) => ({ ...course, state: stateOf(course, today), daysLeft: null, revisionDays: null }));

	const all = [...exams, ...unscheduled];
	const upcoming = exams.filter((exam) => exam.state === 'upcoming' || exam.state === 'today');
	const past = exams.filter((exam) => exam.state === 'awaiting_result' || exam.state === 'passed' || exam.state === 'failed')
		.concat(unscheduled.filter((exam) => exam.state === 'passed' || exam.state === 'failed'));

	const credits = {
		total: all.reduce((sum, exam) => sum + credit(exam), 0),
		acquired: all.filter((exam) => exam.state === 'passed').reduce((sum, exam) => sum + credit(exam), 0),
		failed: all.filter((exam) => exam.state === 'failed').reduce((sum, exam) => sum + credit(exam), 0),
		pending: 0
	};
	credits.pending = credits.total - credits.acquired - credits.failed;

	const graded = all.filter((exam) => exam.examGrade !== null);
	const weight = graded.reduce((sum, exam) => sum + credit(exam), 0);
	const average = graded.length === 0
		? null
		: weight > 0
			? graded.reduce((sum, exam) => sum + exam.examGrade! * credit(exam), 0) / weight
			: graded.reduce((sum, exam) => sum + exam.examGrade!, 0) / graded.length;

	const next = upcoming[0] ?? null;
	const session = { exams, upcoming, past, unscheduled: unscheduled.filter((exam) => exam.state === 'unscheduled'), next, credits, average, gradedCount: graded.length };
	return { ...session, message: encouragement(session, all) };
}

function encouragement(session: Omit<ExamSession, 'message'>, all: SessionExam[]): ExamSession['message'] {
	const { next, credits, upcoming, past } = session;
	const failed = all.filter((exam) => exam.state === 'failed');
	const awaiting = all.filter((exam) => exam.state === 'awaiting_result');

	if (all.length === 0) {
		return { tone: 'steady', title: 'Aucun cours pour l’instant', body: 'Ajoute tes cours et leurs dates d’examen pour suivre ta session ici.' };
	}
	if (next?.state === 'today') {
		const body = next.studyPercent === null
			? 'Fais confiance au travail déjà fourni. Bonne chance.'
			: `Tu as étudié ${Math.round(next.studyPercent)} % de la matière : fais confiance au travail déjà fourni. Bonne chance.`;
		return { tone: 'focus', title: `C’est le jour J pour ${next.name}`, body };
	}
	if (upcoming.length === 0 && awaiting.length === 0 && session.unscheduled.length === 0 && past.length > 0) {
		if (failed.length === 0) {
			return { tone: 'celebrate', title: 'Session réussie', body: credits.total > 0 ? `Les ${formatCredits(credits.acquired)} sont validés. Profite de ce moment, il est mérité.` : 'Tous tes examens sont réussis. Profite de ce moment, il est mérité.' };
		}
		return { tone: 'support', title: 'Session terminée', body: `${formatCredits(credits.acquired)} validés. ${plural(failed.length, 'examen')} à repasser : ce n’est qu’une étape, tu sais maintenant où concentrer tes efforts.` };
	}
	if (past.length > 0 && next) {
		const remaining = upcoming.length;
		const acquired = credits.acquired > 0 ? ` ${formatCredits(credits.acquired)} déjà validés.` : '';
		const support = failed.length > 0 ? ' Un examen raté n’efface pas le reste : continue.' : '';
		return { tone: failed.length ? 'support' : 'steady', title: `${plural(past.length, 'examen')} derrière toi, plus que ${remaining}`, body: `Prochain : ${next.name} dans ${plural(next.daysLeft ?? 0, 'jour')}.${acquired}${support}`.trim() };
	}
	if (next) {
		const percent = next.studyPercent;
		const days = plural(next.daysLeft ?? 0, 'jour');
		if (percent !== null && percent >= 70) return { tone: 'steady', title: 'Tu es sur la bonne voie', body: `${Math.round(percent)} % de ${next.name} est déjà étudié, et l’examen est dans ${days}. Garde ce rythme.` };
		if (percent !== null && percent > 0) return { tone: 'focus', title: `${next.name} dans ${days}`, body: `${Math.round(percent)} % de la matière est étudiée. Un chapitre à la fois : chaque séance compte.` };
		return { tone: 'focus', title: `${next.name} dans ${days}`, body: 'Commence par un premier chapitre aujourd’hui : le plus dur, c’est de s’y mettre.' };
	}
	if (awaiting.length > 0) {
		return { tone: 'steady', title: 'En attente des résultats', body: `Ajoute tes notes au fur et à mesure pour suivre tes crédits validés.` };
	}
	return { tone: 'steady', title: 'Fixe tes dates d’examen', body: 'Indique la date de chaque examen pour voir ta session se dessiner.' };
}
