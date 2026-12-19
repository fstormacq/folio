/**
 * Minimal Ollama client (native fetch, no dependency).
 * Every call fails soft: errors become `null` so pages fall back to rule-based texts.
 */
import { z } from 'zod';

export type OllamaModel = { name: string; size: number; modifiedAt: string | null };

export type PullState = {
	name: string;
	status: 'running' | 'done' | 'error';
	/** Last status line reported by Ollama ("pulling manifest", "downloading"...). */
	detail: string | null;
	completed: number | null;
	total: number | null;
	error: string | null;
	startedAt: string;
};

export const GENERATION_TIMEOUT_MS = 120_000;
const LIST_TIMEOUT_MS = 3_000;

/** Base URL of the Ollama server, or null when the feature is not configured. */
export function ollamaUrl(): string | null {
	const value = process.env.OLLAMA_URL?.trim();
	return value ? value.replace(/\/+$/, '') : null;
}

const tagsResponse = z.object({
	models: z.array(z.object({ name: z.string(), size: z.number().optional(), modified_at: z.string().optional() })).default([])
});

/** Installed models, or null when Ollama is not configured or unreachable. */
export async function listModels(): Promise<OllamaModel[] | null> {
	const base = ollamaUrl();
	if (!base) return null;
	try {
		const response = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(LIST_TIMEOUT_MS) });
		if (!response.ok) return null;
		const parsed = tagsResponse.safeParse(await response.json());
		if (!parsed.success) return null;
		return parsed.data.models
			.map((model) => ({ name: model.name, size: model.size ?? 0, modifiedAt: model.modified_at ?? null }))
			.sort((a, b) => a.name.localeCompare(b.name));
	} catch {
		return null;
	}
}

// One generation at a time: a CPU-only server cannot run two in parallel without both crawling.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(job: () => Promise<T>): Promise<T> {
	const run = queue.then(job, job);
	queue = run.catch(() => undefined);
	return run;
}

const inflight = new Map<string, Promise<unknown>>();

const chatResponse = z.object({ message: z.object({ content: z.string() }) });

export type ChatJsonOptions<T> = {
	model: string;
	system: string;
	prompt: string;
	schema: z.ZodType<T>;
	/** Max tokens to generate. */
	maxTokens?: number;
	/** Identical keys share one request while it runs. */
	dedupeKey?: string;
	/** Called right before the request starts; returning false skips it (outdated job). */
	stillWanted?: () => boolean;
	timeoutMs?: number;
};

/** Asks the model for a JSON object matching `schema` (Ollama structured outputs). Never throws. */
export function chatJson<T>(options: ChatJsonOptions<T>): Promise<T | null> {
	const key = options.dedupeKey;
	if (key) {
		const running = inflight.get(key);
		if (running) return running as Promise<T | null>;
	}
	const promise = enqueue(() => runChat(options));
	if (key) {
		inflight.set(key, promise);
		void promise.finally(() => inflight.delete(key));
	}
	return promise;
}

async function runChat<T>(options: ChatJsonOptions<T>): Promise<T | null> {
	const base = ollamaUrl();
	if (!base) return null;
	if (options.stillWanted && !options.stillWanted()) return null;
	try {
		const response = await fetch(`${base}/api/chat`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			signal: AbortSignal.timeout(options.timeoutMs ?? GENERATION_TIMEOUT_MS),
			body: JSON.stringify({
				model: options.model,
				stream: false,
				format: z.toJSONSchema(options.schema),
				keep_alive: '10m',
				// Short texts: reasoning models would spend the whole token budget thinking.
				think: false,
				options: { temperature: 0.7, num_predict: options.maxTokens ?? 300 },
				messages: [
					{ role: 'system', content: options.system },
					{ role: 'user', content: options.prompt }
				]
			})
		});
		if (!response.ok) return null;
		const envelope = chatResponse.safeParse(await response.json());
		if (!envelope.success) return null;
		const parsed = options.schema.safeParse(JSON.parse(envelope.data.message.content));
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

export async function ping(): Promise<boolean> {
	return (await listModels()) !== null;
}

let pull: PullState | null = null;

export function pullStatus(): PullState | null {
	return pull ? { ...pull } : null;
}

const pullLine = z.object({ status: z.string().optional(), error: z.string().optional(), completed: z.number().optional(), total: z.number().optional() });

/** Starts downloading a model in the background. Returns false if another download is running. */
export function startPull(name: string): boolean {
	const base = ollamaUrl();
	if (!base || pull?.status === 'running') return false;
	const state: PullState = { name, status: 'running', detail: null, completed: null, total: null, error: null, startedAt: new Date().toISOString() };
	pull = state;
	void (async () => {
		try {
			const response = await fetch(`${base}/api/pull`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ model: name, stream: true })
			});
			if (!response.ok || !response.body) throw new Error(`Ollama a répondu ${response.status}.`);
			const decoder = new TextDecoder();
			let buffer = '';
			const reader = response.body.getReader();
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				buffer += decoder.decode(value, { stream: true });
				const lines = buffer.split('\n');
				buffer = lines.pop() ?? '';
				for (const line of lines) {
					if (!line.trim()) continue;
					const parsed = pullLine.safeParse(JSON.parse(line));
					if (!parsed.success) continue;
					if (parsed.data.error) throw new Error(parsed.data.error);
					state.detail = parsed.data.status ?? state.detail;
					if (parsed.data.total) {
						state.total = parsed.data.total;
						state.completed = parsed.data.completed ?? 0;
					}
					if (parsed.data.status === 'success') state.status = 'done';
				}
			}
			if (state.status === 'running') state.status = 'done';
		} catch (error) {
			state.status = 'error';
			state.error = error instanceof Error ? error.message : 'Téléchargement impossible.';
		}
	})();
	return true;
}

/** Test helper: forget the download state. */
export function resetPullState() {
	pull = null;
}
