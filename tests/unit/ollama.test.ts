import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const previous = { url: process.env.OLLAMA_URL };
const schema = z.object({ title: z.string() });

const json = (body: unknown, init: { ok?: boolean; status?: number } = {}) =>
	({ ok: init.ok ?? true, status: init.status ?? 200, json: async () => body }) as Response;
const chat = (content: unknown) => json({ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } });

async function load() {
	vi.resetModules();
	return import('../../src/lib/server/ai/ollama');
}
const options = (extra: Record<string, unknown> = {}) => ({ model: 'm1', system: 's', prompt: 'p', schema, ...extra });

beforeEach(() => {
	process.env.OLLAMA_URL = 'http://ollama:11434';
});
afterEach(() => {
	vi.unstubAllGlobals();
	if (previous.url === undefined) delete process.env.OLLAMA_URL;
	else process.env.OLLAMA_URL = previous.url;
});

describe('client Ollama : configuration', () => {
	it('renvoie null quand OLLAMA_URL n’est pas défini', async () => {
		delete process.env.OLLAMA_URL;
		const { ollamaUrl } = await load();
		expect(ollamaUrl()).toBeNull();
	});

	it('retire les slashs finaux', async () => {
		process.env.OLLAMA_URL = ' http://ollama:11434// ';
		const { ollamaUrl } = await load();
		expect(ollamaUrl()).toBe('http://ollama:11434');
	});
});

describe('client Ollama : listModels', () => {
	it('renvoie les modèles triés par nom', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => json({ models: [{ name: 'zeta', size: 2 }, { name: 'alpha', size: 1, modified_at: '2027-01-01' }] })));
		const { listModels } = await load();
		expect(await listModels()).toEqual([
			{ name: 'alpha', size: 1, modifiedAt: '2027-01-01', digest: null, parameterSize: null, quantization: null, family: null },
			{ name: 'zeta', size: 2, modifiedAt: null, digest: null, parameterSize: null, quantization: null, family: null }
		]);
	});

	it('renvoie le digest et les détails, vides ou absents devenant null', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => json({ models: [
			{ name: 'a', size: 1, digest: 'abc', details: { parameter_size: '4.3B', quantization_level: 'Q4_K_M', family: 'gemma3' } },
			{ name: 'b', size: 1, digest: '', details: { parameter_size: '', family: '' } }
		] })));
		const { listModels } = await load();
		expect(await listModels()).toEqual([
			{ name: 'a', size: 1, modifiedAt: null, digest: 'abc', parameterSize: '4.3B', quantization: 'Q4_K_M', family: 'gemma3' },
			{ name: 'b', size: 1, modifiedAt: null, digest: null, parameterSize: null, quantization: null, family: null }
		]);
	});

	it('renvoie null si fetch échoue ou si la réponse n’est pas ok', async () => {
		const { listModels } = await load();
		vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down'); }));
		expect(await listModels()).toBeNull();
		vi.stubGlobal('fetch', vi.fn(async () => json({}, { ok: false, status: 500 })));
		expect(await listModels()).toBeNull();
	});

	it('renvoie null sans OLLAMA_URL, sans appeler fetch', async () => {
		delete process.env.OLLAMA_URL;
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		const { listModels } = await load();
		expect(await listModels()).toBeNull();
		expect(fetchMock).not.toHaveBeenCalled();
	});
});

describe('client Ollama : chatJson', () => {
	it('renvoie l’objet analysé pour un JSON valide', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => chat({ title: 'Salut' })));
		const { chatJson } = await load();
		expect(await chatJson(options())).toEqual({ title: 'Salut' });
	});

	it('envoie le modèle, stream false, think false et un schéma JSON dans format', async () => {
		const fetchMock = vi.fn(async (..._args: unknown[]) => chat({ title: 'x' }));
		vi.stubGlobal('fetch', fetchMock);
		const { chatJson } = await load();
		await chatJson(options());
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe('http://ollama:11434/api/chat');
		const body = JSON.parse(init.body as string);
		expect(body.model).toBe('m1');
		expect(body.stream).toBe(false);
		// Reasoning models would otherwise spend the whole token budget thinking.
		expect(body.think).toBe(false);
		expect(body.format).toMatchObject({ type: 'object' });
		expect(body.format.properties).toHaveProperty('title');
	});

	it('renvoie null pour un JSON invalide, un schéma non respecté, un statut non ok ou une erreur réseau', async () => {
		const { chatJson } = await load();
		vi.stubGlobal('fetch', vi.fn(async () => chat('pas du json {')));
		expect(await chatJson(options())).toBeNull();
		vi.stubGlobal('fetch', vi.fn(async () => chat({ autre: 1 })));
		expect(await chatJson(options())).toBeNull();
		vi.stubGlobal('fetch', vi.fn(async () => json({}, { ok: false, status: 503 })));
		expect(await chatJson(options())).toBeNull();
		vi.stubGlobal('fetch', vi.fn(async () => { throw new DOMException('timeout', 'TimeoutError'); }));
		expect(await chatJson(options())).toBeNull();
	});

	it('redemande une fois quand la réponse est invalide', async () => {
		const fetchMock = vi.fn().mockResolvedValueOnce(chat('pas du json')).mockResolvedValueOnce(chat({ title: 'ok' }));
		vi.stubGlobal('fetch', fetchMock);
		const { chatJson } = await load();
		expect(await chatJson(options())).toEqual({ title: 'ok' });
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('abandonne après deux réponses invalides, sans redemander sur une erreur serveur', async () => {
		const invalid = vi.fn().mockResolvedValue(chat({ wrong: true }));
		vi.stubGlobal('fetch', invalid);
		let client = await load();
		expect(await client.chatJson(options())).toBeNull();
		expect(invalid).toHaveBeenCalledTimes(2);

		const serverError = vi.fn().mockResolvedValue(json({}, { ok: false, status: 404 }));
		vi.stubGlobal('fetch', serverError);
		client = await load();
		expect(await client.chatJson(options())).toBeNull();
		expect(serverError).toHaveBeenCalledTimes(1);
	});

	it('mutualise deux appels simultanés avec la même dedupeKey', async () => {
		const fetchMock = vi.fn(async () => chat({ title: 'un' }));
		vi.stubGlobal('fetch', fetchMock);
		const { chatJson } = await load();
		const [a, b] = await Promise.all([chatJson(options({ dedupeKey: 'k' })), chatJson(options({ dedupeKey: 'k' }))]);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(a).toEqual({ title: 'un' });
		expect(b).toEqual(a);
	});

	it('n’appelle pas fetch quand stillWanted renvoie false', async () => {
		const fetchMock = vi.fn(async () => chat({ title: 'x' }));
		vi.stubGlobal('fetch', fetchMock);
		const { chatJson } = await load();
		expect(await chatJson(options({ stillWanted: () => false }))).toBeNull();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('sérialise les générations : la seconde attend la fin de la première', async () => {
		let release!: (value: Response) => void;
		const events: string[] = [];
		const fetchMock = vi.fn((..._args: unknown[]) => {
			events.push(`fetch${fetchMock.mock.calls.length}`);
			if (fetchMock.mock.calls.length === 1) return new Promise<Response>((resolve) => { release = resolve; });
			return Promise.resolve(chat({ title: 'deux' }));
		});
		vi.stubGlobal('fetch', fetchMock);
		const { chatJson } = await load();
		const first = chatJson(options({ dedupeKey: 'a' }));
		const second = chatJson(options({ dedupeKey: 'b' }));
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(fetchMock).toHaveBeenCalledTimes(1);
		release(chat({ title: 'un' }));
		expect(await first).toEqual({ title: 'un' });
		expect(await second).toEqual({ title: 'deux' });
		expect(events).toEqual(['fetch1', 'fetch2']);
	});
});

describe('client Ollama : deleteModel', () => {
	it('envoie DELETE /api/delete avec le modèle et renvoie true', async () => {
		const fetchMock = vi.fn(async (..._args: unknown[]) => json({}));
		vi.stubGlobal('fetch', fetchMock);
		const { deleteModel } = await load();
		expect(await deleteModel('m1')).toBe(true);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe('http://ollama:11434/api/delete');
		expect(init.method).toBe('DELETE');
		expect(JSON.parse(init.body as string)).toEqual({ model: 'm1' });
	});

	it('renvoie false sur un statut d’erreur, une erreur réseau ou sans OLLAMA_URL', async () => {
		const { deleteModel } = await load();
		vi.stubGlobal('fetch', vi.fn(async () => json({}, { ok: false, status: 404 })));
		expect(await deleteModel('m1')).toBe(false);
		vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down'); }));
		expect(await deleteModel('m1')).toBe(false);
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		delete process.env.OLLAMA_URL;
		expect(await deleteModel('m1')).toBe(false);
		expect(fetchMock).not.toHaveBeenCalled();
	});
});

/** A pull response whose stream stays open until `finish`, and fails when the signal is aborted. */
function controlledPull() {
	let controller!: ReadableStreamDefaultController<Uint8Array>;
	const state = { signal: undefined as AbortSignal | undefined, calls: 0 };
	const encoder = new TextEncoder();
	const response = (signal?: AbortSignal | null) => {
		state.signal = signal ?? undefined;
		state.calls++;
		const body = new ReadableStream<Uint8Array>({
			start(c) {
				controller = c;
				signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError')));
			}
		});
		return { ok: true, status: 200, body } as Response;
	};
	return {
		state,
		response,
		send: (line: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`)),
		finish: () => controller.close()
	};
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const tags = (digest: string | null) => json({ models: [{ name: 'm1:latest', size: 1, ...(digest ? { digest } : {}) }] });

describe('client Ollama : téléchargements', () => {
	it('un téléchargement sans digest est une installation, terminée en done avec changed null', async () => {
		const pullBody = controlledPull();
		vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => (url.endsWith('/api/pull') ? pullBody.response(init?.signal) : tags('d1'))));
		const { startPull, pullStatus } = await load();
		expect(startPull('m1')).toBe(true);
		expect(startPull('m2')).toBe(false);
		await settle();
		pullBody.send({ status: 'downloading', total: 100, completed: 40 });
		await settle();
		expect(pullStatus()).toMatchObject({ name: 'm1', kind: 'install', status: 'running', completed: 40, total: 100, changed: null });
		pullBody.finish();
		await settle();
		expect(pullStatus()).toMatchObject({ status: 'done', kind: 'install', changed: null });
	});

	it('une mise à jour compare le digest relu : changed true si différent, false si identique', async () => {
		for (const [after, expected] of [['d2', true], ['d1', false]] as const) {
			const pullBody = controlledPull();
			vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => (url.endsWith('/api/pull') ? pullBody.response(init?.signal) : tags(after))));
			const { startPull, pullStatus } = await load();
			expect(startPull('m1', 'd1')).toBe(true);
			await settle();
			pullBody.finish();
			await settle();
			expect(pullStatus()).toMatchObject({ status: 'done', kind: 'update', changed: expected });
		}
	});

	it('changed reste null quand un digest est inconnu', async () => {
		const pullBody = controlledPull();
		vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => (url.endsWith('/api/pull') ? pullBody.response(init?.signal) : tags(null))));
		const { startPull, pullStatus } = await load();
		startPull('m1', 'd1');
		await settle();
		pullBody.finish();
		await settle();
		expect(pullStatus()).toMatchObject({ status: 'done', kind: 'update', changed: null });
	});

	it('cancelPull interrompt la requête, passe en cancelled et le reste', async () => {
		const pullBody = controlledPull();
		vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => pullBody.response(init?.signal)));
		const { startPull, cancelPull, pullStatus } = await load();
		startPull('m1');
		await settle();
		expect(cancelPull('m1')).toBe(true);
		expect(pullStatus()?.status).toBe('cancelled');
		expect(pullBody.state.signal?.aborted).toBe(true);
		await settle();
		expect(pullStatus()).toMatchObject({ status: 'cancelled', error: null });
	});

	it('cancelPull renvoie false sans téléchargement en cours pour ce nom', async () => {
		const pullBody = controlledPull();
		vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => pullBody.response(init?.signal)));
		const { startPull, cancelPull } = await load();
		expect(cancelPull('m1')).toBe(false);
		startPull('m1');
		await settle();
		expect(cancelPull('autre')).toBe(false);
	});

	it('un nouveau téléchargement peut démarrer tout de suite et l’ancien annulé ne touche plus à l’état', async () => {
		const first = controlledPull();
		const second = controlledPull();
		let n = 0;
		vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => (++n === 1 ? first : second).response(init?.signal)));
		const { startPull, cancelPull, pullStatus } = await load();
		startPull('m1');
		await settle();
		cancelPull('m1');
		expect(startPull('m2')).toBe(true);
		await settle();
		expect(first.state.signal?.aborted).toBe(true);
		await settle();
		expect(pullStatus()).toMatchObject({ name: 'm2', status: 'running', error: null });
	});

	it('forgetPull efface un état terminé mais pas un téléchargement en cours', async () => {
		const pullBody = controlledPull();
		vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => (url.endsWith('/api/pull') ? pullBody.response(init?.signal) : tags('d1'))));
		const { startPull, forgetPull, pullStatus } = await load();
		startPull('m1');
		await settle();
		forgetPull('m1');
		expect(pullStatus()?.status).toBe('running');
		pullBody.finish();
		await settle();
		forgetPull('m1');
		expect(pullStatus()).toBeNull();
	});
});
