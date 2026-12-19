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

async function setup(options: { url?: string | null; fetchImpl?: (url: string) => Promise<Response> } = {}) {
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
	const call = (name: 'saveSettings' | 'pullModel' | 'clearCache' | 'testModel', who: unknown, fields: Record<string, string> = {}) => {
		const request = new Request('http://localhost/admin/ia', { method: 'POST', body: new URLSearchParams(fields) });
		return page.actions[name]!({ request, locals: { user: who } } as never) as Promise<any>;
	};
	return { page, settings, admin, user, call, fetchMock };
}

const save = { enabled: 'on', sessionMessagesEnabled: 'on', sessionMessagesModel: 'm1' };

describe('administration IA : accès', () => {
	it('refuse un utilisateur non admin (403) pour le chargement et les actions', async () => {
		const t = await setup();
		await expect(Promise.resolve().then(() => t.page.load({ locals: { user: t.user } } as never))).rejects.toMatchObject({ status: 403 });
		for (const name of ['saveSettings', 'pullModel', 'clearCache', 'testModel'] as const) {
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
		expect(t.fetchMock.mock.calls.some(([url]: [string]) => String(url).endsWith('/api/pull'))).toBe(false);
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
