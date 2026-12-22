/**
 * Minimal Ollama client (native fetch, no dependency).
 * Every call fails soft: errors become `null` so pages fall back to rule-based texts.
 */
import { z } from 'zod';

export type OllamaModel = {
	name: string;
	size: number;
	modifiedAt: string | null;
	digest: string | null;
	/** Number of parameters as reported by Ollama ("4.3B"). */
	parameterSize: string | null;
	quantization: string | null;
	family: string | null;
};

export type PullState = {
	name: string;
	kind: 'install' | 'update';
	status: 'running' | 'done' | 'error' | 'cancelled';
	/** Last status line reported by Ollama ("pulling manifest", "verifying sha256 digest"...). */
	detail: string | null;
	/** Preparing: manifest, nothing received yet. Finishing: checks and install, after the last byte. */
	phase: 'preparing' | 'downloading' | 'finishing';
	/** Bytes over every file of the model (weights, vision projector...), not just the current one. */
	completed: number | null;
	total: number | null;
	error: string | null;
	startedAt: string;
	/** After an update: whether a newer version was fetched. null when unknown. */
	changed: boolean | null;
};

export const GENERATION_TIMEOUT_MS = 120_000;
const LIST_TIMEOUT_MS = 3_000;

/** Base URL of the Ollama server, or null when the feature is not configured. */
export function ollamaUrl(): string | null {
	const value = process.env.OLLAMA_URL?.trim();
	return value ? value.replace(/\/+$/, '') : null;
}

const tagsResponse = z.object({
	models: z.array(z.object({
		name: z.string(),
		size: z.number().optional(),
		modified_at: z.string().optional(),
		digest: z.string().optional(),
		details: z.object({ parameter_size: z.string().nullish(), quantization_level: z.string().nullish(), family: z.string().nullish() }).nullish()
	})).default([])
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
			.map((model) => ({
				name: model.name,
				size: model.size ?? 0,
				modifiedAt: model.modified_at ?? null,
				digest: model.digest || null,
				parameterSize: model.details?.parameter_size || null,
				quantization: model.details?.quantization_level || null,
				family: model.details?.family || null
			}))
			.sort((a, b) => a.name.localeCompare(b.name));
	} catch {
		return null;
	}
}

// One generation at a time: a CPU-only server cannot run two in parallel without both crawling.
let queue: Promise<unknown> = Promise.resolve();
/** Jobs running or waiting. Beyond this, the wait would be too long to be worth it. */
const MAX_QUEUED = 8;
let queued = 0;
function enqueue<T>(job: () => Promise<T>): Promise<T> {
	queued++;
	const run = queue.then(job, job).finally(() => queued--);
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
	/** How long Ollama keeps the model in RAM after the answer ('0' unloads it at once). */
	keepAlive?: string;
	timeoutMs?: number;
};

/** Asks the model for a JSON object matching `schema` (Ollama structured outputs). Null on failure or when the queue is full. Never throws. */
export function chatJson<T>(options: ChatJsonOptions<T>): Promise<T | null> {
	const key = options.dedupeKey;
	if (key) {
		const running = inflight.get(key);
		if (running) return running as Promise<T | null>;
	}
	if (queued >= MAX_QUEUED) return Promise.resolve(null);
	const promise = enqueue(() => runChat(options));
	if (key) {
		inflight.set(key, promise);
		void promise.finally(() => inflight.delete(key));
	}
	return promise;
}

/** Attempts per generation: a reply that fails validation (bad JSON, off-style text) is asked again once. */
const ATTEMPTS = 2;

async function runChat<T>(options: ChatJsonOptions<T>): Promise<T | null> {
	const base = ollamaUrl();
	if (!base) return null;
	if (options.stillWanted && !options.stillWanted()) return null;
	for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
		const result = await chatOnce(base, options);
		if (result.kind === 'ok') return result.value;
		if (result.kind === 'unavailable') return null;
	}
	return null;
}

type ChatResult<T> = { kind: 'ok'; value: T } | { kind: 'invalid' } | { kind: 'unavailable' };

async function chatOnce<T>(base: string, options: ChatJsonOptions<T>): Promise<ChatResult<T>> {
	try {
		const response = await fetch(`${base}/api/chat`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			signal: AbortSignal.timeout(options.timeoutMs ?? GENERATION_TIMEOUT_MS),
			body: JSON.stringify({
				model: options.model,
				stream: false,
				// The shape the model must write: input side, so schemas may post-process (transform) the reply.
				format: z.toJSONSchema(options.schema, { io: 'input' }),
				keep_alive: options.keepAlive ?? '1m',
				// Short texts: reasoning models would spend the whole token budget thinking.
				think: false,
				// Low temperature: the model rewords given facts, it should not get creative with them.
				options: { temperature: 0.4, num_predict: options.maxTokens ?? 300 },
				messages: [
					{ role: 'system', content: options.system },
					{ role: 'user', content: options.prompt }
				]
			})
		});
		// Server errors (unknown model, Ollama down) are not worth a retry.
		if (!response.ok) return { kind: 'unavailable' };
		const envelope = chatResponse.safeParse(await response.json());
		if (!envelope.success) return { kind: 'invalid' };
		const parsed = options.schema.safeParse(JSON.parse(envelope.data.message.content));
		return parsed.success ? { kind: 'ok', value: parsed.data } : { kind: 'invalid' };
	} catch (error) {
		return error instanceof SyntaxError ? { kind: 'invalid' } : { kind: 'unavailable' };
	}
}

const psResponse = z.object({
	models: z.array(z.object({ name: z.string(), size: z.number().optional(), size_vram: z.number().optional(), expires_at: z.string().optional() })).default([])
});

export type LoadedModel = { name: string; size: number; expiresAt: string | null };

/** Models currently loaded in RAM, or null when Ollama is unreachable. */
export async function loadedModels(): Promise<LoadedModel[] | null> {
	const base = ollamaUrl();
	if (!base) return null;
	try {
		const response = await fetch(`${base}/api/ps`, { signal: AbortSignal.timeout(LIST_TIMEOUT_MS) });
		if (!response.ok) return null;
		const parsed = psResponse.safeParse(await response.json());
		if (!parsed.success) return null;
		return parsed.data.models.map((model) => ({ name: model.name, size: model.size ?? model.size_vram ?? 0, expiresAt: model.expires_at ?? null }));
	} catch {
		return null;
	}
}

/** Unloads a model from RAM right away. */
export async function unloadModel(name: string): Promise<boolean> {
	const base = ollamaUrl();
	if (!base) return false;
	try {
		const response = await fetch(`${base}/api/generate`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			signal: AbortSignal.timeout(10_000),
			body: JSON.stringify({ model: name, keep_alive: 0 })
		});
		return response.ok;
	} catch {
		return false;
	}
}

/** Deletes a model from the server's disk. */
export async function deleteModel(name: string): Promise<boolean> {
	const base = ollamaUrl();
	if (!base) return false;
	try {
		const response = await fetch(`${base}/api/delete`, {
			method: 'DELETE',
			headers: { 'content-type': 'application/json' },
			signal: AbortSignal.timeout(30_000),
			body: JSON.stringify({ model: name })
		});
		return response.ok;
	} catch {
		return false;
	}
}

/** Ollama names without a tag mean ":latest": "gemma3" and "gemma3:latest" are the same model. */
export function sameModel(a: string, b: string): boolean {
	const normalize = (name: string) => {
		const value = name.trim().toLowerCase();
		return value.includes(':') ? value : `${value}:latest`;
	};
	return normalize(a) === normalize(b);
}

export async function ping(): Promise<boolean> {
	return (await listModels()) !== null;
}

let pull: PullState | null = null;
let pullAbort: AbortController | null = null;

export function pullStatus(): PullState | null {
	return pull ? { ...pull } : null;
}

const pullLine = z.object({ status: z.string().optional(), digest: z.string().optional(), error: z.string().optional(), completed: z.number().optional(), total: z.number().optional() });

const registryManifest = z.object({ layers: z.array(z.object({ size: z.number() })).min(1) });

/**
 * Total download size of a model from the public Ollama registry, or null (other registry, offline).
 * Ollama reports progress one file at a time, so without it the total only grows as files start.
 */
export async function manifestSize(name: string): Promise<number | null> {
	const [path, tag = 'latest'] = name.trim().split(':');
	const segments = path?.split('/') ?? [];
	// "hf.co/org/model" and other hosts: only registry.ollama.ai is known. A dot alone is fine ("qwen3.5").
	if (!path || segments.length > 2 || (segments.length === 2 && segments[0].includes('.'))) return null;
	const repository = path.includes('/') ? path : `library/${path}`;
	try {
		const response = await fetch(`https://registry.ollama.ai/v2/${repository}/manifests/${tag}`, {
			headers: { accept: 'application/vnd.docker.distribution.manifest.v2+json' },
			signal: AbortSignal.timeout(5_000)
		});
		if (!response.ok) return null;
		const parsed = registryManifest.safeParse(await response.json());
		return parsed.success ? parsed.data.layers.reduce((sum, layer) => sum + layer.size, 0) : null;
	} catch {
		return null;
	}
}

/** Final steps Ollama reports once every byte is there. */
const finishingStatus = /^(verifying|writing|removing|success)/i;

/**
 * Starts downloading a model in the background. Returns false if another download is running.
 * Passing the installed digest (null if unknown) makes it an update.
 */
export function startPull(name: string, previousDigest?: string | null): boolean {
	const base = ollamaUrl();
	if (!base || pull?.status === 'running') return false;
	const state: PullState = {
		name, kind: previousDigest === undefined ? 'install' : 'update', status: 'running',
		detail: null, phase: 'preparing', completed: null, total: null, error: null, startedAt: new Date().toISOString(), changed: null
	};
	const abort = new AbortController();
	pull = state;
	pullAbort = abort;
	// Files seen so far, by digest: their bytes add up into one progress bar.
	const files = new Map<string, { total: number; completed: number }>();
	let expected: number | null = null;
	const refresh = () => {
		const values = [...files.values()];
		if (!values.length) return;
		const seen = values.reduce((sum, file) => sum + file.total, 0);
		state.total = Math.max(seen, expected ?? 0);
		state.completed = Math.min(values.reduce((sum, file) => sum + file.completed, 0), state.total);
	};
	void manifestSize(name).then((size) => {
		expected = size;
		refresh();
	});
	void (async () => {
		try {
			const response = await fetch(`${base}/api/pull`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				signal: abort.signal,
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
						files.set(parsed.data.digest ?? parsed.data.status ?? '', { total: parsed.data.total, completed: parsed.data.completed ?? 0 });
						if (state.phase === 'preparing') state.phase = 'downloading';
						refresh();
					}
					if (parsed.data.status && finishingStatus.test(parsed.data.status)) state.phase = 'finishing';
				}
			}
			if (previousDigest) {
				const digest = (await listModels())?.find((model) => sameModel(model.name, name))?.digest;
				state.changed = digest ? digest !== previousDigest : null;
			}
			if (!abort.signal.aborted) state.status = 'done';
		} catch (error) {
			// A cancelled download already has its final status.
			if (abort.signal.aborted) return;
			state.status = 'error';
			state.error = error instanceof Error ? error.message : 'Téléchargement impossible.';
		}
	})();
	return true;
}

/** Stops the running download of a model. Ollama keeps the partial files and resumes from them next time. */
export function cancelPull(name: string): boolean {
	if (pull?.status !== 'running' || !sameModel(pull.name, name)) return false;
	pull.status = 'cancelled';
	pullAbort?.abort();
	return true;
}

/** Drops the outcome of a finished download, once the model it talks about is gone. */
export function forgetPull(name: string) {
	if (pull && pull.status !== 'running' && sameModel(pull.name, name)) pull = null;
}

/** Test helper: forget the download state. */
export function resetPullState() {
	pull = null;
}
