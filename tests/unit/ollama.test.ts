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
			{ name: 'alpha', size: 1, modifiedAt: '2027-01-01' },
			{ name: 'zeta', size: 2, modifiedAt: null }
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
