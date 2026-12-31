/**
 * Spike of issue #5: what Folio knows, for a chat about the courses. Two ways to use it:
 * `chatSystem` puts everything in the prompt of a model, `presets` answers a few fixed questions with
 * the rules alone. Fictional data: the sandbox, always seen from the same day. Not used by the app.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { courseFacts, plural, sessionFacts } from '../../src/lib/server/ai/prompts';
import type { ExamSession } from '../../src/lib/server/domain/exam-session';
import { compareUrgency } from '../../src/lib/server/domain/study-plan';
import { planStatusLabels } from '../../src/lib/format';
import type { Chapter, CourseSummary, DayTask, Semester, StudyPace } from '../../src/lib/types';

export const TODAY = '2027-01-08';

export type View = {
	semester: Semester;
	courses: CourseSummary[];
	chapters: Map<string, Chapter[]>;
	pace: StudyPace;
	session: ExamSession;
	/** Suggestion of the day chosen by the rules; empty outside the study periods. */
	tasks: DayTask[];
};
export type SemesterKey = 'blocus' | 'finished';

/** The sandbox in a temporary database, read through the services of the app. */
export async function sandboxViews(): Promise<{ views: Record<SemesterKey, View>; close: () => void }> {
	const root = mkdtempSync(join(tmpdir(), 'folio-chat-'));
	// Read when the database module is loaded: hence the dynamic imports.
	process.env.DATABASE_PATH = join(root, 'app.sqlite');
	const { sqlite, db } = await import('../../src/lib/server/db');
	const { users } = await import('../../src/lib/server/db/schema');
	const { applyMigrations } = await import('../../scripts/migration-lib.mjs');
	const { seedSandbox } = await import('../../scripts/sandbox-seed.mjs');
	const { semestersForUser } = await import('../../src/lib/server/services/ownership');
	const { semesterCourses } = await import('../../src/lib/server/services/overview');
	const { semesterExams } = await import('../../src/lib/server/services/exam-overview');
	const { peekDayPlan } = await import('../../src/lib/server/services/day-plan');
	await applyMigrations(sqlite, resolve('migrations'));
	seedSandbox(sqlite, TODAY);
	const user = db.select().from(users).get()!;
	const view = (name: string): View => {
		const semester = semestersForUser(user.id).find((item) => item.name.endsWith(name))!;
		const { courses, chapters, pace } = semesterCourses(semester, TODAY);
		return { semester, courses, chapters, pace, session: semesterExams(semester, TODAY).session, tasks: peekDayPlan(user.id, semester, TODAY)?.plan.tasks ?? [] };
	};
	return {
		views: { blocus: view('blocus'), finished: view('terminé') },
		close: () => {
			sqlite.close();
			rmSync(root, { recursive: true, force: true });
		}
	};
}

/* ---------- Facts in plain French ---------- */

const dateFormat = new Intl.DateTimeFormat('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const day = (iso: string) => dateFormat.format(new Date(`${iso}T00:00:00Z`));
const quoted = (chapters: Chapter[]) => chapters.map((chapter) => `« ${chapter.title} »`).join(', ');
const at = (course: { examTime: string | null }) => (course.examTime ? ` à ${course.examTime.replace(/^0/, '').replace(':', ' h ')}` : '');

const withoutNotes = (view: View, course: CourseSummary) => view.chapters.get(course.id)!.filter((chapter) => chapter.seenStatus === 'done' && chapter.notesStatus !== 'done');
const toStudy = (view: View, course: CourseSummary) => view.chapters.get(course.id)!.filter((chapter) => chapter.studyStatus !== 'done');
const studied = ({ plan }: CourseSummary) => `${plan.studied ? plural(plan.studied, 'chapitre étudié', 'chapitres étudiés') : 'aucun chapitre étudié'} sur ${plan.total}`;
const lateCourses = (view: View) => view.courses.filter((course) => course.plan.status === 'behind').sort((a, b) => compareUrgency(a.plan, b.plan));

/** Status of a course and where the current pace leads. Null when there is nothing left to plan. */
function outlook({ plan }: CourseSummary): string | null {
	if (!['ahead', 'on_track', 'behind', 'watch'].includes(plan.status) || !plan.projectedFinish || plan.marginDays === null) return null;
	const limit = plan.examDateIsEstimated ? 'le début de la session' : plan.revisionDays ? 'le début des révisions' : 'l’examen';
	const margin = plan.marginDays >= 0 ? `avec ${plural(plan.marginDays, 'jour')} de marge avant ${limit}` : `trop tard : il faudrait finir avant ${limit}`;
	return `${planStatusLabels[plan.status]} : au rythme actuel, tous les chapitres seront étudiés vers le ${day(plan.projectedFinish)}, ${margin}.`;
}

function chapterLine(chapter: Chapter): string {
	const study = { done: 'étudié', in_progress: 'étude commencée, pas terminée', not_started: 'pas encore étudié' }[chapter.studyStatus];
	const notes = chapter.notesStatus === 'done' ? 'notes prêtes' : chapter.seenStatus === 'done' ? 'vu en cours mais notes pas prêtes' : 'pas encore vu en cours';
	return `« ${chapter.title} » : ${study}, ${notes}${chapter.pages ? `, ${chapter.pages} pages` : ''}.`;
}

function courseLines(view: View, course: CourseSummary): string[] {
	const list = view.chapters.get(course.id)!;
	const title = `## ${course.name} (${plural(course.credits ?? 0, 'crédit')})`;
	// `courseFacts` is never asked about an empty course in the app: it would say that everything is studied.
	if (!list.length) return [title, `- L’examen est le ${day(course.plan.examDate)}.`, '- Aucun chapitre encodé dans Folio.'];
	const time = at(course);
	return [
		title,
		...courseFacts(course, TODAY, list).constats.map((line) => `- ${line}`),
		...(time && course.plan.daysLeft >= 0 ? [`- Heure de l’examen : ${time.slice(3)}.`] : []),
		...[outlook(course)].flatMap((line) => (line ? [`- ${line}`] : [])),
		`- Matière étudiée, selon la longueur des chapitres : ${course.progress.study.percent} %.`,
		'- Chapitres :',
		...list.map((chapter) => `  - ${chapterLine(chapter)}`)
	];
}

/** Everything the model may talk about, already computed: it has nothing to work out. */
export function chatContext(view: View): string {
	const { pace, courses } = view;
	const late = lateCourses(view);
	const missing = courses.filter((course) => course.plan.notesBacklog > 0);
	return [
		`Nous sommes le ${day(TODAY)}.`,
		'',
		'# Vue d’ensemble',
		...sessionFacts(view.session, TODAY).bilan.map((line) => `- ${line}`),
		...(view.tasks.length ? [
			`- Cours en retard : ${late.length ? late.map((course) => course.name).join(', ') : 'aucun'}.`,
			`- Chapitres vus en cours sans notes prêtes : ${missing.map((course) => `${course.name} (${course.plan.notesBacklog})`).join(', ') || 'aucun'}.`,
			...(pace.perDay ? [`- Rythme actuel : ${Math.round(pace.perDay)} pages par jour. Rythme nécessaire pour tout finir à temps : ${Math.round(pace.neededPerDay)} pages par jour.${pace.perDay < pace.neededPerDay ? ' Le rythme actuel ne suffit pas.' : ''}`] : []),
			'- Tâches conseillées aujourd’hui, dans l’ordre :',
			...view.tasks.map((task, index) => `  ${index + 1}. ${task.label} (${task.courseName}). ${task.reason}`)
		] : []),
		...courses.flatMap((course) => ['', ...courseLines(view, course)])
	].join('\n');
}

export function chatSystem(view: View): string {
	return [
		'Tu es l’assistant de Folio. Tu réponds en français aux questions d’un·e étudiant·e sur ses cours, en le tutoyant.',
		'Utilise uniquement les données ci-dessous, calculées par Folio : elles sont exactes. Ne calcule rien et n’invente rien : aucun chiffre, aucune date, aucun chapitre.',
		'Si la réponse n’est pas dans les données, dis-le. Si la question contredit les données, signale-le.',
		'Réponds en 3 phrases maximum, sans liste ni mise en forme.',
		'',
		chatContext(view)
	].join('\n');
}

/* ---------- The cheaper option: fixed questions answered by the rules ---------- */

/** "Que dois-je rattraper ?": the late course with the highest load, else the notes missing for the nearest exam. */
export function catchUp(view: View): string {
	const [course] = lateCourses(view);
	if (!course) return missingNotes(view);
	const notes = withoutNotes(view, course);
	return `Commence par ${course.name} : ce cours est en retard et l’examen est dans ${plural(course.plan.daysLeft, 'jour')} (${day(course.plan.examDate)}). Avancement : ${studied(course)}${notes.length ? `, et des notes manquent pour ${quoted(notes)}` : ''}.`;
}

/** "Où en est ce cours ?" */
export function courseStatus(view: View, name: string): string {
	const course = view.courses.find((item) => item.name === name)!;
	const { plan } = course;
	const rest = toStudy(view, course);
	return [
		plan.examDateIsEstimated ? `${name} : la date de l’examen n’est pas encore fixée.` : `${name} : l’examen est dans ${plural(plan.daysLeft, 'jour')}, le ${day(plan.examDate)}${at(course)}.`,
		outlook(course),
		rest.length ? `Avancement : ${studied(course)}. Reste à étudier : ${quoted(rest)}${plan.planIncomplete ? ', et les chapitres pas encore encodés' : ''}.` : null
	].filter(Boolean).join(' ');
}

/** "Que faire aujourd'hui ?": the list the home page already shows. */
export const today = (view: View) => view.tasks.map((task, index) => `${index + 1}. ${task.label} (${task.courseName}). ${task.reason}`).join(' ');

/** "Mon prochain examen ?" */
export const nextExam = (view: View) => (view.session.next ? `${courseStatus(view, view.session.next.name)} C’est ton prochain examen.` : 'Aucun examen à venir.');

/** "Où me manque-t-il des notes ?" */
export function missingNotes(view: View): string {
	const list = view.courses.filter((course) => course.plan.notesBacklog > 0).sort((a, b) => b.plan.notesBacklog - a.plan.notesBacklog);
	return list.length ? `Des notes manquent pour ces chapitres vus en cours. ${list.map((course) => `${course.name} (${course.plan.notesBacklog}) : ${quoted(withoutNotes(view, course))}.`).join(' ')}` : 'Toutes les notes des chapitres vus en cours sont prêtes.';
}

/** "Le bilan de ma session ?" */
export const sessionReport = (view: View) => sessionFacts(view.session, TODAY).bilan.join(' ');
