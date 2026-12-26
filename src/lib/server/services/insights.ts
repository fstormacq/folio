/**
 * AI texts with a database cache. Page loads only peek at the cache: links preload on
 * hover, so a load must never start a generation. The page asks for a missing text once displayed.
 * Nothing here ever throws: on any failure the page keeps its rule-based texts.
 */
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '$lib/server/db';
import { aiInsights, courses, semesters } from '$lib/server/db/schema';
import { chatJson, ollamaUrl } from '$lib/server/ai/ollama';
import { courseFacts, courseOutput, coursePrompt, inputHash, sessionFacts, sessionOutput, sessionPrompt, sessionRefs } from '$lib/server/ai/prompts';
import { activeModel, getAiSettings, type AiFeature } from './ai-settings';
import type { ExamSession } from '$lib/server/domain/exam-session';
import type { Chapter, CourseInsight, CourseSummary, Insight, SessionInsight } from '$lib/types';

export type InsightSource<T> = {
	/** What is known now, without generating anything. */
	peek: () => Insight<T>;
	/** The cached text, or a new one. Null when the feature is off or on failure. */
	generate: () => Promise<T | null>;
};

type Kind = 'session' | 'course';

// Latest hash requested per subject: queued jobs for outdated data are skipped.
const latest = new Map<string, string>();

// Hash → end of the pause after a failed generation, so that each visit does not ask again.
const FAILURE_PAUSE_MS = 10 * 60 * 1000;
const failures = new Map<string, number>();

export function recentlyFailed(hash: string): boolean {
	return (failures.get(hash) ?? 0) > Date.now();
}

export function rememberFailure(hash: string) {
	const now = Date.now();
	for (const [key, until] of failures) if (until <= now) failures.delete(key);
	failures.set(hash, now + FAILURE_PAUSE_MS);
}

function subjectExists(kind: Kind, id: string): boolean {
	const row = kind === 'course'
		? db.select({ id: courses.id }).from(courses).where(eq(courses.id, id)).get()
		: db.select({ id: semesters.id }).from(semesters).where(eq(semesters.id, id)).get();
	return row !== undefined;
}

function cached<T>(userId: string, kind: Kind, subjectId: string, hash: string, schema: z.ZodType<T>): T | null {
	try {
		const row = db.select().from(aiInsights)
			.where(and(eq(aiInsights.userId, userId), eq(aiInsights.kind, kind), eq(aiInsights.subjectId, subjectId))).get();
		if (!row || row.inputHash !== hash) return null;
		const parsed = schema.safeParse(JSON.parse(row.contentJson));
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

function store(userId: string, kind: Kind, subjectId: string, hash: string, model: string, content: unknown) {
	// The subject may have been deleted while the model was writing.
	if (!subjectExists(kind, subjectId)) return;
	const values = { userId, kind, subjectId, inputHash: hash, model, contentJson: JSON.stringify(content), createdAt: new Date().toISOString() };
	db.insert(aiInsights).values(values)
		.onConflictDoUpdate({ target: [aiInsights.userId, aiInsights.kind, aiInsights.subjectId], set: values }).run();
}

type InsightOptions<Out, T> = {
	feature: AiFeature;
	kind: Kind;
	userId: string;
	subjectId: string;
	facts: unknown;
	prompt: { system: string; prompt: string; maxTokens: number };
	output: z.ZodType<Out>;
	stored: z.ZodType<T>;
	toStored: (output: Out) => T;
};

const off: InsightSource<never> = { peek: () => null, generate: async () => null };

function insight<Out, T>(options: InsightOptions<Out, T>): InsightSource<T> {
	if (!ollamaUrl()) return off;
	const model = activeModel(options.feature);
	if (!model) return off;
	const hash = inputHash(options.kind, model, options.facts);
	const hit = () => cached(options.userId, options.kind, options.subjectId, hash, options.stored);
	return {
		peek: () => {
			const value = hit();
			if (value) return { state: 'ready', value };
			return recentlyFailed(hash) ? null : { state: 'pending', key: hash };
		},
		generate: async () => hit() ?? (recentlyFailed(hash) ? null : write(options, model, hash))
	};
}

function write<Out, T>(options: InsightOptions<Out, T>, model: string, hash: string): Promise<T | null> {
	const subject = `${options.userId}:${options.kind}:${options.subjectId}`;
	latest.set(subject, hash);
	let asked = false;
	return chatJson({
		model,
		system: options.prompt.system,
		prompt: options.prompt.prompt,
		maxTokens: options.prompt.maxTokens,
		schema: options.output,
		dedupeKey: hash,
		keepAlive: getAiSettings().keepAlive,
		stillWanted: () => (asked = latest.get(subject) === hash)
	}).then((output) => {
		if (!output) {
			// Skipped jobs (outdated, queue full) are not failures of the model.
			if (asked) rememberFailure(hash);
			return null;
		}
		const content = options.toStored(output);
		try {
			store(options.userId, options.kind, options.subjectId, hash, model, content);
		} catch {
			// The user may have been deleted meanwhile: show the text anyway, just don't cache it.
		}
		return content;
	}).catch(() => null).finally(() => {
		if (latest.get(subject) === hash) latest.delete(subject);
	});
}

const sessionStoredSchema = sessionOutput.pick({ title: true, body: true }).extend({
	exams: z.record(z.string(), z.string())
});

export function sessionInsight(userId: string, semesterId: string, session: ExamSession, today: string): InsightSource<SessionInsight> {
	if (session.exams.length + session.unscheduled.length === 0 && session.past.length === 0) return off;
	const facts = sessionFacts(session, today);
	const refs = sessionRefs(session);
	return insight({
		feature: 'sessionMessages',
		kind: 'session',
		userId,
		subjectId: semesterId,
		facts,
		prompt: sessionPrompt(facts),
		output: sessionOutput,
		stored: sessionStoredSchema,
		toStored: (output) => ({
			title: output.title,
			body: output.body,
			exams: Object.fromEntries(output.exams.flatMap((exam) => {
				const id = refs.get(exam.ref.trim().toUpperCase());
				return id ? [[id, exam.line]] : [];
			}))
		})
	});
}

export function courseInsight(userId: string, course: CourseSummary, today: string, chapters: Chapter[] = []): InsightSource<CourseInsight> {
	if (course.plan.status === 'empty') return off;
	const facts = courseFacts(course, today, chapters);
	return insight({
		feature: 'courseAnalysis',
		kind: 'course',
		userId,
		subjectId: course.id,
		facts,
		prompt: coursePrompt(facts),
		output: courseOutput,
		stored: courseOutput,
		toStored: (output) => output
	});
}

export function clearInsights(): number {
	failures.clear();
	return db.delete(aiInsights).run().changes;
}

export function insightCount(): number {
	return db.select({ userId: aiInsights.userId }).from(aiInsights).all().length;
}
