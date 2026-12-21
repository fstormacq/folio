import Database from 'better-sqlite3';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyMigrations } from '../../scripts/migration-lib.mjs';

const migrationsDirectory = resolve(fileURLToPath(new URL('../../migrations/', import.meta.url)));
let temporaryDirectory = '';
let closeDatabase: (() => void) | null = null;
const previous = { db: process.env.DATABASE_PATH, url: process.env.OLLAMA_URL, model: process.env.AI_MODEL };
const restore = (key: string, value: string | undefined) => {
	if (value === undefined) delete process.env[key];
	else process.env[key] = value;
};

afterEach(async () => {
	closeDatabase?.();
	closeDatabase = null;
	if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
	temporaryDirectory = '';
	restore('DATABASE_PATH', previous.db);
	restore('OLLAMA_URL', previous.url);
	restore('AI_MODEL', previous.model);
	vi.unstubAllGlobals();
	vi.resetModules();
});

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;

async function setup(options: { url?: string | null; fetchImpl?: (url: string, init?: RequestInit) => Promise<Response> } = {}) {
	temporaryDirectory = await mkdtemp(join(tmpdir(), 'folio-ai-test-'));
	const path = join(temporaryDirectory, 'app.sqlite');
	const migrationDatabase = new Database(path);
	migrationDatabase.pragma('foreign_keys = ON');
	await applyMigrations(migrationDatabase, migrationsDirectory);
	migrationDatabase.close();
	process.env.DATABASE_PATH = path;
	delete process.env.AI_MODEL;
	if (options.url === null) delete process.env.OLLAMA_URL;
	else process.env.OLLAMA_URL = options.url ?? 'http://ollama:11434';
	const fetchMock = vi.fn(options.fetchImpl ?? (async (url: string) => {
		if (url.startsWith('https://registry.ollama.ai/')) return { ok: false, status: 404, json: async () => ({}) } as Response;
		if (url.endsWith('/api/tags')) return ok({ models: [{ name: 'm1' }, { name: 'm2' }] });
		return ok({ message: { content: JSON.stringify({ title: 'Courage', body: 'Tu avances.', exams: [] }) } });
	}));
	vi.stubGlobal('fetch', fetchMock);
	vi.resetModules();

	const [{ sqlite }, page, settings] = await Promise.all([
		import('../../src/lib/server/db'),
		import('../../src/routes/admin/ia/+page.server'),
		import('../../src/lib/server/services/ai-settings')
	]);
	closeDatabase = () => sqlite.close();
	const admin = { id: 'a', role: 'admin', username: 'admin' };
	const user = { id: 'u', role: 'user', username: 'user' };
	const call = (name: 'saveSettings' | 'pullModel' | 'clearCache' | 'testModel' | 'deleteModel' | 'updateModel' | 'cancelPull', who: unknown, fields: Record<string, string> = {}) => {
		const request = new Request('http://localhost/admin/ia', { method: 'POST', body: new URLSearchParams(fields) });
		return page.actions[name]!({ request, locals: { user: who } } as never) as Promise<any>;
	};
	return { page, settings, admin, user, call, fetchMock };
}

const ndjson = (lines: unknown[] = []) => new ReadableStream<Uint8Array>({ start(c) { for (const line of lines) c.enqueue(new TextEncoder().encode(`${JSON.stringify(line)}\n`)); } });
/** Fake Ollama: m1 (loaded in RAM) and m2 installed; a pull stays open until its signal is aborted. */
function fakeOllama(options: { deleteOk?: boolean; loaded?: string[]; models?: string[] } = {}) {
	const names = options.models ?? ['m1', 'm2'];
	return async (url: string, init?: RequestInit) => {
		if (url.endsWith('/api/tags')) return ok({ models: names.map((name) => ({ name, size: 10, digest: `d-${name}` })) });
		if (url.endsWith('/api/ps')) return ok({ models: (options.loaded ?? []).map((name) => ({ name, size: 10 })) });
		if (url.endsWith('/api/delete')) return { ok: options.deleteOk ?? true, status: options.deleteOk === false ? 500 : 200, json: async () => ({}) } as Response;
		if (url.endsWith('/api/pull')) {
			const body = new ReadableStream<Uint8Array>({ start(c) { init?.signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError'))); } });
			return { ok: true, status: 200, body } as Response;
		}
		if (url.endsWith('/api/generate')) return ok({});
		return ok({ message: { content: JSON.stringify({ title: 'Courage', body: 'Tu avances.', exams: [] }) } });
	};
}
const callsTo = (t: { fetchMock: { mock: { calls: unknown[][] } } }, suffix: string) => t.fetchMock.mock.calls.filter(([url]) => String(url).endsWith(suffix));

const save = { enabled: 'on', sessionMessagesEnabled: 'on', sessionMessagesModel: 'm1' };

describe('administration IA : accès', () => {
	it('refuse un utilisateur non admin (403) pour le chargement et les actions', async () => {
		const t = await setup();
		await expect(Promise.resolve().then(() => t.page.load({ locals: { user: t.user } } as never))).rejects.toMatchObject({ status: 403 });
		for (const name of ['saveSettings', 'pullModel', 'clearCache', 'testModel', 'deleteModel', 'updateModel', 'cancelPull'] as const) {
			await expect(t.call(name, t.user, save)).rejects.toMatchObject({ status: 403 });
		}
	});

	it('charge l’état pour un admin', async () => {
		const t = await setup();
		const data = (await t.page.load({ locals: { user: t.admin } } as never)) as any;
		expect(data).toMatchObject({ configured: true, reachable: true, cachedCount: 0 });
		expect(data.models.map((m: { name: string }) => m.name)).toEqual(['m1', 'm2']);
	});
});

describe('administration IA : saveSettings', () => {
	it('enregistre les réglages (case absente = false)', async () => {
		const t = await setup();
		const result = await t.call('saveSettings', t.admin, save);
		expect(result).toMatchObject({ ok: true });
		const settings = t.settings.getAiSettings();
		expect(settings.enabled).toBe(true);
		expect(settings.sessionMessages).toEqual({ enabled: true, model: 'm1' });
		expect(settings.courseAnalysis.enabled).toBe(false);
		expect(settings.courseAnalysis.model).toBeNull();
	});

	it('refuse un modèle non installé sans modifier les réglages', async () => {
		const t = await setup();
		const before = structuredClone(t.settings.getAiSettings());
		const result = await t.call('saveSettings', t.admin, { ...save, sessionMessagesModel: 'inconnu' });
		expect(result.status).toBe(400);
		expect(t.settings.getAiSettings()).toEqual(before);
	});

	it('refuse sans OLLAMA_URL', async () => {
		const t = await setup({ url: null });
		const result = await t.call('saveSettings', t.admin, save);
		expect(result.status).toBe(400);
		expect(t.settings.getAiSettings().enabled).toBe(false);
	});
});

describe('administration IA : autres actions', () => {
	it('refuse un nom de modèle invalide au téléchargement', async () => {
		const t = await setup();
		const result = await t.call('pullModel', t.admin, { name: 'bad name!' });
		expect(result.status).toBe(400);
	});
	it('pullModel refuse un modèle déjà installé, avec ou sans tag', async () => {
		const t = await setup();
		for (const name of ['m1', 'M1:latest']) {
			const result = await t.call('pullModel', t.admin, { name });
			expect(result.status).toBe(409);
			expect(result.data.error).toContain('déjà installé');
		}
		expect(t.fetchMock.mock.calls.some(([url]) => String(url).endsWith('/api/pull'))).toBe(false);
	});


	it('vide le cache', async () => {
		const t = await setup();
		const result = await t.call('clearCache', t.admin);
		expect(result).toMatchObject({ ok: true });
	});

	it('teste un modèle et renvoie le texte et la durée', async () => {
		const t = await setup();
		await t.call('saveSettings', t.admin, save);
		const result = await t.call('testModel', t.admin, { feature: 'sessionMessages' });
		expect(result.ok).toBe(true);
		expect(result.test.text).toContain('Courage');
		expect(result.test.model).toBe('m1');
		expect(typeof result.test.seconds).toBe('number');
	});
});

describe('administration IA : deleteModel', () => {
	const saveBoth = { enabled: 'on', sessionMessagesEnabled: 'on', sessionMessagesModel: 'm1', courseAnalysisEnabled: 'on', courseAnalysisModel: 'm2' };

	it('renvoie 502 si Ollama est injoignable et 404 si le modèle n’est pas installé', async () => {
		let t = await setup({ fetchImpl: async () => { throw new Error('down'); } });
		expect((await t.call('deleteModel', t.admin, { name: 'm1' })).status).toBe(502);
		closeDatabase?.(); closeDatabase = null;
		t = await setup();
		expect((await t.call('deleteModel', t.admin, { name: 'inconnu' })).status).toBe(404);
		expect(callsTo(t, '/api/delete')).toHaveLength(0);
	});

	it('renvoie 409 pendant le téléchargement ou la mise à jour de ce modèle', async () => {
		const t = await setup({ fetchImpl: fakeOllama() });
		expect((await t.call('updateModel', t.admin, { name: 'm1' })).ok).toBe(true);
		const result = await t.call('deleteModel', t.admin, { name: 'M1:latest' });
		expect(result.status).toBe(409);
		expect(callsTo(t, '/api/delete')).toHaveLength(0);
		await t.call('cancelPull', t.admin, { name: 'm1' });
	});

	it('supprime le modèle, remet à null les fonctions qui l’utilisaient et garde le reste et le cache', async () => {
		const t = await setup({ fetchImpl: fakeOllama() });
		await t.call('saveSettings', t.admin, saveBoth);
		const { sqlite } = await import('../../src/lib/server/db');
		sqlite.pragma('foreign_keys = OFF');
		sqlite.prepare("INSERT INTO ai_insights (user_id, kind, subject_id, input_hash, model, content_json, created_at) VALUES ('u', 'course', 'c', 'h', 'm1', '{}', '2027-01-01')").run();
		const result = await t.call('deleteModel', t.admin, { name: 'm1' });
		expect(result).toMatchObject({ ok: true });
		expect(typeof result.message).toBe('string');
		const [, init] = callsTo(t, '/api/delete')[0] as [string, RequestInit];
		expect(init.method).toBe('DELETE');
		expect(JSON.parse(init.body as string)).toEqual({ model: 'm1' });
		const settings = t.settings.getAiSettings();
		expect(settings.sessionMessages).toEqual({ enabled: true, model: null });
		expect(settings.courseAnalysis).toEqual({ enabled: true, model: 'm2' });
		expect(settings.enabled).toBe(true);
		const { insightCount } = await import('../../src/lib/server/services/insights');
		expect(insightCount()).toBe(1);
	});

	it('décharge d’abord le modèle quand /api/ps le liste, sinon n’appelle pas /api/generate', async () => {
		let t = await setup({ fetchImpl: fakeOllama({ loaded: ['m1:latest'] }) });
		await t.call('deleteModel', t.admin, { name: 'm1' });
		const generate = callsTo(t, '/api/generate');
		expect(generate).toHaveLength(1);
		expect(JSON.parse((generate[0][1] as RequestInit).body as string)).toMatchObject({ model: 'm1', keep_alive: 0 });
		const order = t.fetchMock.mock.calls.map(([url]) => String(url).split('/api/')[1]);
		expect(order.indexOf('generate')).toBeLessThan(order.indexOf('delete'));
		closeDatabase?.(); closeDatabase = null;
		t = await setup({ fetchImpl: fakeOllama() });
		await t.call('deleteModel', t.admin, { name: 'm1' });
		expect(callsTo(t, '/api/generate')).toHaveLength(0);
	});

	it('renvoie 502 si la suppression échoue, sans toucher aux réglages', async () => {
		const t = await setup({ fetchImpl: fakeOllama({ deleteOk: false }) });
		await t.call('saveSettings', t.admin, saveBoth);
		const before = structuredClone(t.settings.getAiSettings());
		expect((await t.call('deleteModel', t.admin, { name: 'm1' })).status).toBe(502);
		expect(t.settings.getAiSettings()).toEqual(before);
	});
});

describe('administration IA : updateModel et cancelPull', () => {
	it('updateModel renvoie 502, 404 ou 409 selon le cas', async () => {
		let t = await setup({ fetchImpl: async () => { throw new Error('down'); } });
		expect((await t.call('updateModel', t.admin, { name: 'm1' })).status).toBe(502);
		closeDatabase?.(); closeDatabase = null;
		t = await setup({ fetchImpl: fakeOllama() });
		expect((await t.call('updateModel', t.admin, { name: 'inconnu' })).status).toBe(404);
		expect((await t.call('updateModel', t.admin, { name: 'm1' })).ok).toBe(true);
		expect((await t.call('updateModel', t.admin, { name: 'm2' })).status).toBe(409);
		await t.call('cancelPull', t.admin, { name: 'm1' });
	});

	it('updateModel lance le téléchargement du nom installé, en mise à jour', async () => {
		const t = await setup({ fetchImpl: fakeOllama({ models: ['m1:latest'] }) });
		const result = await t.call('updateModel', t.admin, { name: 'm1' });
		expect(result).toMatchObject({ ok: true });
		await new Promise((resolve) => setTimeout(resolve, 20));
		const [pull] = callsTo(t, '/api/pull') as [string, RequestInit][];
		expect(JSON.parse(pull[1].body as string)).toMatchObject({ model: 'm1:latest' });
		const data = (await t.page.load({ locals: { user: t.admin } } as never)) as any;
		expect(data.pull).toMatchObject({ kind: 'update', status: 'running' });
		await t.call('cancelPull', t.admin, { name: 'm1' });
	});

	it('cancelPull renvoie 409 sans téléchargement correspondant, sinon annule', async () => {
		const t = await setup({ fetchImpl: fakeOllama() });
		expect((await t.call('cancelPull', t.admin, { name: 'm1' })).status).toBe(409);
		await t.call('updateModel', t.admin, { name: 'm1' });
		expect((await t.call('cancelPull', t.admin, { name: 'm2' })).status).toBe(409);
		expect((await t.call('cancelPull', t.admin, { name: 'm1' })).ok).toBe(true);
		const data = (await t.page.load({ locals: { user: t.admin } } as never)) as any;
		expect(data.pull.status).toBe('cancelled');
	});
});

describe('administration IA : comparaison de modèles', () => {
	it('refuse (400) un modèle comparé non installé', async () => {
		const t = await setup({ fetchImpl: fakeOllama() });
		expect((await t.call('testModel', t.admin, { feature: 'sessionMessages', model: 'inconnu' })).status).toBe(400);
		expect(callsTo(t, '/api/chat')).toHaveLength(0);
	});

	it('utilise le modèle comparé avec keep_alive 0 et renvoie test { feature, model, seconds, text }', async () => {
		const t = await setup({ fetchImpl: fakeOllama() });
		const result = await t.call('testModel', t.admin, { feature: 'sessionMessages', model: 'm2' });
		expect(result.ok).toBe(true);
		expect(result.test).toMatchObject({ feature: 'sessionMessages', model: 'm2' });
		expect(typeof result.test.seconds).toBe('number');
		expect(result.test.text).toContain('Courage');
		const body = JSON.parse((callsTo(t, '/api/chat')[0][1] as RequestInit).body as string);
		expect(body).toMatchObject({ model: 'm2', keep_alive: '0' });
	});
});
