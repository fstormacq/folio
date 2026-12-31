import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { chartAxes, progressSteps, type ChartChapter } from '../../src/lib/progress-chart';
import { chapterWeights } from '../../src/lib/server/domain/chapter-weight';

const START = '2026-09-14';
const TODAY = '2026-10-12';
const DATES = { start: START, examDate: '2027-01-15', today: TODAY };

function ch(id: string, over: Partial<ChartChapter> = {}): ChartChapter {
	return { id, seenStatus: 'not_started', notesStatus: 'not_started', studyStatus: 'not_started', seenCompletedOn: null, notesCompletedOn: null, studyCompletedOn: null, ...over };
}

const seen = (on: string | null) => ({ seenStatus: 'done', seenCompletedOn: on }) as const;
const notes = (on: string | null) => ({ notesStatus: 'done', notesCompletedOn: on }) as const;
const study = (on: string | null) => ({ studyStatus: 'done', studyCompletedOn: on }) as const;
const step = (date: string, seen = 0, notes = 0, study = 0) => ({ date, seen, notes, study });

describe('courbe d’avancement', () => {
	it('compte dès le début du quadrimestre ce qui a été fini avant', () => {
		const chapters = [ch('a', seen('2026-08-01')), ch('b', seen('2026-09-13')), ch('c', seen(START)), ch('d')];
		expect(progressSteps(chapters, {}, 4, DATES)).toEqual([step(START, 0.75), step(TODAY, 0.75)]);
	});

	it('ne fait qu’une marche pour tout ce qui est fini le même jour', () => {
		const day = '2026-09-21';
		const chapters = [ch('a', { ...seen(day), ...notes(day), ...study(day) }), ch('b', seen(day))];
		expect(progressSteps(chapters, {}, 4, DATES)).toEqual([step(START), step(day, 0.5, 0.25, 0.25), step(TODAY, 0.5, 0.25, 0.25)]);
	});

	it('inclut aujourd’hui et ignore les dates futures', () => {
		const chapters = [ch('a', seen(TODAY)), ch('b', seen('2026-10-13')), ch('c', study('2026-12-01'))];
		expect(progressSteps(chapters, {}, 4, DATES)).toEqual([step(START), step(TODAY, 0.25)]);
	});

	it('s’arrête à la date d’examen sans perdre ce qui a été fini après', () => {
		const dates = { ...DATES, today: '2027-01-20' };
		expect(progressSteps([ch('a', study('2027-01-18')), ch('b')], {}, 2, dates)).toEqual([step(START), step('2027-01-15', 0, 0, 0.5)]);
	});

	it('n’a qu’une marche tant que le quadrimestre n’a pas commencé', () => {
		const chapters = [ch('a', seen('2026-08-20')), ch('b', seen('2026-09-10'))];
		expect(progressSteps(chapters, {}, 2, { ...DATES, today: '2026-09-01' })).toEqual([step(START, 0.5)]);
	});

	it('laisse à zéro un axe où rien n’est fini', () => {
		expect(progressSteps([ch('a'), ch('b')], {}, 2, DATES)).toEqual([step(START), step(TODAY)]);
		const chapters = [ch('a', { ...seen('2026-09-21'), ...notes('2026-09-28') }), ch('b', seen('2026-10-05'))];
		expect(progressSteps(chapters, {}, 4, DATES)).toEqual([
			step(START),
			step('2026-09-21', 0.25),
			step('2026-09-28', 0.25, 0.25),
			step('2026-10-05', 0.5, 0.25),
			step(TODAY, 0.5, 0.25)
		]);
	});

	it('donne des zéros, jamais NaN, quand le total est nul', () => {
		expect(progressSteps([], {}, 0, DATES)).toEqual([step(START), step(TODAY)]);
		expect(progressSteps([ch('a', seen('2026-09-21'))], { a: 0 }, 0, DATES)).toEqual([step(START), step('2026-09-21'), step(TODAY)]);
	});

	it('ne compte qu’un axe terminé et daté', () => {
		const chapters = [
			ch('a', { seenStatus: 'in_progress', seenCompletedOn: '2026-09-21' }),
			ch('b', { notesStatus: 'not_started', notesCompletedOn: '2026-09-21' }),
			ch('c', study(null))
		];
		expect(progressSteps(chapters, {}, 3, DATES)).toEqual([step(START), step(TODAY)]);
	});

	it('applique les poids, et 1 à un chapitre qui n’en a pas', () => {
		const chapters = [ch('a', seen('2026-09-28')), ch('b', seen('2026-09-21')), ch('c')];
		expect(progressSteps(chapters, { a: 5, c: 2 }, 8, DATES)).toEqual([step(START), step('2026-09-21', 0.125), step('2026-09-28', 0.75), step(TODAY, 0.75)]);
	});

	it('trie les dates des chapitres donnés dans le désordre, sans jamais redescendre', () => {
		const chapters = [ch('a', seen('2026-10-05')), ch('b', seen('2026-09-21')), ch('c', seen('2026-09-28')), ch('d', notes('2026-09-21'))];
		expect(progressSteps(chapters, {}, 4, DATES)).toEqual([
			step(START),
			step('2026-09-21', 0.25, 0.25),
			step('2026-09-28', 0.5, 0.25),
			step('2026-10-05', 0.75, 0.25),
			step(TODAY, 0.75, 0.25)
		]);
	});
});

describe('courbe et anneaux', () => {
	// The overview service opens the database when imported: point it at a temporary one.
	const root = mkdtempSync(join(tmpdir(), 'folio-chart-'));
	beforeAll(() => {
		vi.stubEnv('DATABASE_PATH', join(root, 'app.sqlite'));
	});
	afterAll(async () => {
		(await import('../../src/lib/server/db')).sqlite.close();
		vi.unstubAllEnvs();
		rmSync(root, { recursive: true, force: true });
	});

	it('finit sur les mêmes valeurs que les anneaux', async () => {
		const { progressOf } = await import('../../src/lib/server/services/overview');
		const items = [
			{ ...ch('a', { ...seen('2026-08-30'), ...notes('2026-09-21'), ...study('2026-10-05') }), pages: 20, effort: 2 },
			{ ...ch('b', seen('2026-09-21')), pages: 40, effort: 1 },
			{ ...ch('c', { ...seen('2026-09-28'), ...notes(TODAY) }), pages: null, effort: 0.5 },
			{ ...ch('d', { studyStatus: 'in_progress', studyCompletedOn: '2026-10-01' }), pages: 30, effort: 1 }
		];
		const { weights } = chapterWeights(items, null);
		expect(weights).toEqual([40, 40, 15, 30]);
		const byId = Object.fromEntries(items.map((chapter, index) => [chapter.id, weights[index]]));
		// 8 chapters expected, 4 listed: 125 listed + 4 × 31.25 unlisted.
		const rings = progressOf(items, 8);
		expect(chartAxes.map((axis) => [rings[axis].doneWeight, rings[axis].totalWeight])).toEqual([[95, 250], [55, 250], [40, 250]]);
		const last = progressSteps(items, byId, rings.seen.totalWeight, DATES).at(-1)!;
		expect(last.date).toBe(TODAY);
		expect(last.seen).toBeCloseTo(0.38);
		expect(last.notes).toBeCloseTo(0.22);
		expect(last.study).toBeCloseTo(0.16);
		for (const axis of chartAxes) expect(last[axis]).toBeCloseTo(rings[axis].doneWeight / rings[axis].totalWeight, 10);
	});
});
