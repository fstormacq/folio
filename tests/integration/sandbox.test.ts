import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const root = mkdtempSync(join(tmpdir(), 'folio-sandbox-'));
process.env.DATABASE_PATH = join(root, 'app.sqlite');

const TODAY = '2027-01-08';

describe('bac à sable', () => {
	beforeAll(async () => {
		const { sqlite } = await import('../../src/lib/server/db');
		const { applyMigrations } = await import('../../scripts/migration-lib.mjs');
		const { seedSandbox } = await import('../../scripts/sandbox-seed.mjs');
		await applyMigrations(sqlite, resolve('migrations'));
		seedSandbox(sqlite, TODAY);
	});
	afterEach(() => vi.unstubAllEnvs());
	afterAll(async () => {
		(await import('../../src/lib/server/db')).sqlite.close();
		rmSync(root, { recursive: true, force: true });
	});

	it('crée un quadrimestre par période, dont celui du blocus est affiché', async () => {
		const { sandboxUser } = await import('../../src/lib/server/auth/sandbox');
		const { resolveSemesters } = await import('../../src/lib/server/services/active-semester');
		const { getSemesterPhase } = await import('../../src/lib/server/domain/semester');
		vi.stubEnv('FOLIO_SANDBOX', '1');
		const { all, active } = resolveSemesters(sandboxUser()!, TODAY);
		expect(all.map((semester) => getSemesterPhase(semester, TODAY)).sort()).toEqual(['break', 'courses', 'finished']);
		expect(getSemesterPhase(active!, TODAY)).toBe('break');
	});

	it('ne connecte personne sans la variable du bac à sable', async () => {
		const { sandboxUser } = await import('../../src/lib/server/auth/sandbox');
		vi.stubEnv('FOLIO_SANDBOX', '');
		expect(sandboxUser()).toBeNull();
	});
});
