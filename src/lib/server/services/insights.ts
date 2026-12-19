/**
 * AI texts with a database cache. A cache hit is returned synchronously (no flicker on reload);
 * a miss returns a promise that SvelteKit streams to the page. Nothing here ever throws:
 * on any failure the page keeps its rule-based texts.
 */
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '$lib/server/db';
import { aiInsights } from '$lib/server/db/schema';
import { chatJson, ollamaUrl } from '$lib/server/ai/ollama';
import { courseFacts, courseOutput, coursePrompt, inputHash, sessionFacts, sessionOutput, sessionPrompt, sessionRefs } from '$lib/server/ai/prompts';
import { activeModel, getAiSettings, type AiFeature } from './ai-settings';
import type { ExamSession } from '$lib/server/domain/exam-session';
import type { Chapter, CourseInsight, CourseSummary, SessionInsight } from '$lib/types';

export type { CourseInsight, SessionInsight };

/** null: feature off. A value: cached. A promise: being generated (resolves to null on failure). */
export type Insight<T> = T | Promise<T | null> | null;

type Kind = 'session' | 'course';

// Latest hash requested per subject: queued jobs for outdated data are skipped.
const latest = new Map<string, string>();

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
	const values = { userId, kind, subjectId, inputHash: hash, model, contentJson: JSON.stringify(content), createdAt: new Date().toISOString() };
	db.insert(aiInsights).values(values)
		.onConflictDoUpdate({ target: [aiInsights.userId, aiInsights.kind, aiInsights.subjectId], set: values }).run();
}

function insight<Out, T>(options: {
	feature: AiFeature;
	kind: Kind;
	userId: string;
	subjectId: string;
	facts: unknown;
	prompt: { system: string; prompt: string; maxTokens: number };
	output: z.ZodType<Out>;
	stored: z.ZodType<T>;
	toStored: (output: Out) => T;
}): Insight<T> {
	if (!ollamaUrl()) return null;
	const model = activeModel(options.feature);
	if (!model) return null;
	const hash = inputHash(options.kind, model, options.facts);
	const hit = cached(options.userId, options.kind, options.subjectId, hash, options.stored);
	if (hit) return hit;

	const subject = `${options.userId}:${options.kind}:${options.subjectId}`;
	latest.set(subject, hash);
	return chatJson({
		model,
		system: options.prompt.system,
		prompt: options.prompt.prompt,
		maxTokens: options.prompt.maxTokens,
		schema: options.output,
		dedupeKey: hash,
		keepAlive: getAiSettings().keepAlive,
		stillWanted: () => latest.get(subject) === hash
	}).then((output) => {
		if (!output) return null;
		const content = options.toStored(output);
		try {
			store(options.userId, options.kind, options.subjectId, hash, model, content);
		} catch {
			// The user may have been deleted meanwhile: show the text anyway, just don't cache it.
		}
		return content;
	}).catch(() => null);
}

const sessionStoredSchema = sessionOutput.pick({ title: true, body: true }).extend({
	exams: z.record(z.string(), z.string())
});

export function sessionInsight(userId: string, semesterId: string, session: ExamSession, today: string): Insight<SessionInsight> {
	if (session.exams.length + session.unscheduled.length === 0 && session.past.length === 0) return null;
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

export function courseInsight(userId: string, course: CourseSummary, today: string, chapters: Chapter[] = []): Insight<CourseInsight> {
	if (course.plan.status === 'empty') return null;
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
	return db.delete(aiInsights).run().changes;
}

export function insightCount(): number {
	return db.select({ userId: aiInsights.userId }).from(aiInsights).all().length;
}
