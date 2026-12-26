/**
 * "Que faire aujourd'hui". By default the list comes from the rules and from the state of this
 * morning: it needs no storage and does not move while the tasks are being done. It is stored
 * when the model chose it, or when the user asked for a new one during the day.
 */
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '$lib/server/db';
import { aiInsights } from '$lib/server/db/schema';
import { chatJson, ollamaUrl } from '$lib/server/ai/ollama';
import { dayFacts, dayOutput, dayPrompt, taskLabel, taskReason } from '$lib/server/ai/day-prompt';
import { dayOptions, fitSelection, selectByRules, type DayCandidate, type DayOptions } from '$lib/server/domain/daily-plan';
import { getSemesterPhase } from '$lib/server/domain/semester';
import type { StudyPace } from '$lib/server/domain/study-plan';
import type { DayPlan, Insight, Semester } from '$lib/types';
import { activeModel, getAiSettings } from './ai-settings';
import { recentlyFailed, rememberFailure } from './insights';
import { semesterCourses } from './overview';

const storedPlan = z.object({
	/** A new list was asked for during the day: the model still has to look at it. */
	fresh: z.boolean(),
	byModel: z.boolean(),
	tasks: z.array(z.object({
		kind: z.enum(['study', 'notes', 'revise']),
		courseId: z.string(),
		courseName: z.string(),
		chapterId: z.string().nullable(),
		label: z.string(),
		detail: z.string().nullable(),
		reason: z.string()
	}))
});
type StoredPlan = z.infer<typeof storedPlan>;

/** The suggestion is for study periods; during the teaching weeks the page keeps its usual plan. */
const isStudyTime = (semester: Semester, today: string) => ['pre_blocus', 'break', 'exams'].includes(getSemesterPhase(semester, today));

const where = (userId: string, semesterId: string) =>
	and(eq(aiInsights.userId, userId), eq(aiInsights.kind, 'day'), eq(aiInsights.subjectId, semesterId));

function read(userId: string, semesterId: string, today: string): (StoredPlan & { createdAt: string }) | null {
	const row = db.select().from(aiInsights).where(where(userId, semesterId)).get();
	if (!row || row.inputHash !== today) return null;
	try {
		const parsed = storedPlan.safeParse(JSON.parse(row.contentJson));
		return parsed.success ? { ...parsed.data, createdAt: row.createdAt } : null;
	} catch {
		return null;
	}
}

function store(userId: string, semesterId: string, today: string, model: string, plan: StoredPlan) {
	const values = { userId, kind: 'day' as const, subjectId: semesterId, inputHash: today, model, contentJson: JSON.stringify(plan), createdAt: new Date().toISOString() };
	db.insert(aiInsights).values(values)
		.onConflictDoUpdate({ target: [aiInsights.userId, aiInsights.kind, aiInsights.subjectId], set: values }).run();
}

function optionsOf(semester: Semester, today: string, asOf: 'morning' | 'now'): { options: DayOptions; pace: StudyPace } {
	const { courses, chapters, weights, pace } = semesterCourses(semester, today, asOf);
	return { pace, options: dayOptions(courses.map((course) => ({ id: course.id, name: course.name, plan: course.plan, chapters: chapters.get(course.id) ?? [], weights })), pace) };
}

function describe(picked: DayCandidate[], { candidates }: DayOptions, pace: StudyPace): StoredPlan['tasks'] {
	const nearest = candidates.find((item) => item.kind === 'study')?.courseId;
	return picked.map((item) => ({
		kind: item.kind,
		courseId: item.courseId,
		courseName: item.courseName,
		chapterId: item.chapter?.id ?? null,
		label: taskLabel(item.kind, item.courseName, item.chapter?.title ?? null, item.chapter?.studyStatus === 'in_progress'),
		detail: item.kind === 'study' && item.chapter?.pages ? `${item.chapter.pages} p.` : null,
		reason: taskReason(item, pace, item.courseId === nearest)
	}));
}

const byRules = (semester: Semester, today: string, asOf: 'morning' | 'now') => {
	const { options, pace } = optionsOf(semester, today, asOf);
	return describe(selectByRules(options), options, pace);
};

/** Adds what is already done; tasks whose course or chapter was deleted meanwhile are left out. */
function live(plan: Pick<StoredPlan, 'tasks' | 'byModel'>, semester: Semester, today: string): DayPlan {
	const { courses, chapters } = semesterCourses(semester, today);
	const known = new Set(courses.map((course) => course.id));
	const byId = new Map([...chapters.values()].flat().map((chapter) => [chapter.id, chapter]));
	return {
		byModel: plan.byModel,
		tasks: plan.tasks.flatMap((task) => {
			const chapter = task.chapterId ? byId.get(task.chapterId) : null;
			if (!known.has(task.courseId) || (task.chapterId && !chapter)) return [];
			const done = task.kind === 'study' ? chapter?.studyStatus === 'done' : task.kind === 'notes' ? chapter?.notesStatus === 'done' : null;
			return [{ ...task, done: done ?? null }];
		})
	};
}

function modelFor(): string | null {
	return ollamaUrl() ? activeModel('dailyPlan') : null;
}

const jobKey = (userId: string, semesterId: string, today: string, model: string, askedAt: string) => `day:${userId}:${semesterId}:${today}:${model}:${askedAt}`;

/** The list to show now, and whether the model should be asked. Never starts a generation. */
export function peekDayPlan(userId: string, semester: Semester, today: string): { plan: DayPlan; ai: Insight<DayPlan> } | null {
	if (!isStudyTime(semester, today)) return null;
	const stored = read(userId, semester.id, today);
	const plan = live(stored ?? { byModel: false, tasks: byRules(semester, today, 'morning') }, semester, today);
	const model = modelFor();
	const waiting = plan.tasks.length > 0 && model !== null && (!stored || stored.fresh);
	const key = model ? jobKey(userId, semester.id, today, model, stored?.createdAt ?? '') : '';
	return { plan, ai: waiting && !recentlyFailed(key) ? { state: 'pending', key } : null };
}

/** Asks the model to choose the tasks of the day. Null when it is off, already done or fails: the list shown stays. */
export async function generateDayPlan(userId: string, semester: Semester, today: string): Promise<DayPlan | null> {
	const model = modelFor();
	if (!model || !isStudyTime(semester, today)) return null;
	const stored = read(userId, semester.id, today);
	if (stored && !stored.fresh) return live(stored, semester, today);
	const key = jobKey(userId, semester.id, today, model, stored?.createdAt ?? '');
	if (recentlyFailed(key)) return null;
	const { options, pace } = optionsOf(semester, today, stored ? 'now' : 'morning');
	if (!options.candidates.length) return null;
	const reply = await chatJson({ model, ...dayPrompt(dayFacts(options, pace)), schema: dayOutput(options), dedupeKey: key, keepAlive: getAiSettings().keepAlive });
	if (!reply) {
		rememberFailure(key);
		return null;
	}
	// Another list was asked for, or the semester deleted, while the model was choosing.
	if (read(userId, semester.id, today)?.createdAt !== stored?.createdAt) return null;
	const plan: StoredPlan = { fresh: false, byModel: true, tasks: describe(fitSelection(reply.tasks, options), options, pace) };
	try {
		store(userId, semester.id, today, model, plan);
		return live(plan, semester, today);
	} catch {
		return null;
	}
}

/** "Recalculer": a new list from what is left now. */
export function refreshDayPlan(userId: string, semester: Semester, today: string) {
	if (isStudyTime(semester, today)) store(userId, semester.id, today, 'rules', { fresh: true, byModel: false, tasks: byRules(semester, today, 'now') });
}
