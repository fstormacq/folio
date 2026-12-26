import { describe, expect, it } from 'vitest';
import { parseChapterLine } from '../../src/lib/chapter-weight';
import { averagePages, chapterWeights } from '../../src/lib/server/domain/chapter-weight';

const ch = (pages: number | null, effort = 1) => ({ pages, effort });

describe('poids des chapitres', () => {
	it('multiplie les pages par l’effort', () => {
		expect(chapterWeights([ch(20, 2), ch(200), ch(40, 0.5)], null).weights).toEqual([40, 200, 20]);
	});

	it('donne le même poids à tous sans aucune page', () => {
		expect(chapterWeights([ch(null), ch(null)], null)).toEqual({ weights: [1, 1], unlisted: 1 });
	});

	it('estime les pages par la moyenne du cours, sinon du quadrimestre, et garde l’effort', () => {
		expect(chapterWeights([ch(10), ch(30), ch(null, 1.5)], 500).weights).toEqual([10, 30, 30]);
		expect(chapterWeights([ch(null), ch(null, 2)], 50).weights).toEqual([50, 100]);
		expect(chapterWeights([], 50).unlisted).toBe(50);
		expect(averagePages([ch(null)])).toBeNull();
	});
});

describe('ligne collée', () => {
	it('lit les pages et l’effort', () => {
		expect(parseChapterLine('Dérivées | 200')).toEqual({ title: 'Dérivées', pages: 200, effort: 1 });
		expect(parseChapterLine('Dérivées|45 p. | 1,5')).toEqual({ title: 'Dérivées', pages: 45, effort: 1.5 });
		expect(parseChapterLine('A | B | 12')).toEqual({ title: 'A | B', pages: 12, effort: 1 });
	});

	it('garde la ligne entière quand la fin n’est pas un poids valide', () => {
		for (const line of ['Chapitre 3', 'Vecteurs | matrices', 'Titre | 0', 'Titre | 200 | 3', '| 200', 'Titre | 9999']) {
			expect(parseChapterLine(line)).toEqual({ title: line, pages: null, effort: 1 });
		}
	});
});
