import { describe, expect, it } from 'vitest';
import { updateAxisProgress, validateAxisDates } from '../../src/lib/server/domain/chapter-progress';

describe('états datés d’un axe de chapitre', () => {
	it('propose aujourd’hui au début d’un état en cours', () => {
		expect(updateAxisProgress('not_started', { startedOn: null, completedOn: null }, 'in_progress', { startedOn: null, completedOn: null }, '2026-10-25'))
			.toEqual({ startedOn: '2026-10-25', completedOn: null });
	});

	it('termine sans inventer une date de début', () => {
		expect(updateAxisProgress('not_started', { startedOn: null, completedOn: null }, 'done', { startedOn: null, completedOn: null }, '2026-10-25'))
			.toEqual({ startedOn: null, completedOn: '2026-10-25' });
	});

	it('efface la date de fin à la réouverture et conserve la date de début', () => {
		expect(updateAxisProgress('done', { startedOn: '2026-10-10', completedOn: '2026-10-20' }, 'in_progress', { startedOn: '2026-10-10', completedOn: '2026-10-20' }, '2026-10-25'))
			.toEqual({ startedOn: '2026-10-10', completedOn: null });
	});

	it('efface les deux dates au retour à non commencé', () => {
		expect(updateAxisProgress('done', { startedOn: '2026-10-10', completedOn: '2026-10-20' }, 'not_started', { startedOn: null, completedOn: null }, '2026-10-25'))
			.toEqual({ startedOn: null, completedOn: null });
	});

	it('refuse les dates futures et un début postérieur à la fin', () => {
		expect(validateAxisDates({ startedOn: '2026-10-26', completedOn: null }, '2026-10-25')).toBe('future');
		expect(validateAxisDates({ startedOn: '2026-10-20', completedOn: '2026-10-19' }, '2026-10-25')).toBe('order');
		expect(validateAxisDates({ startedOn: '2026-10-19', completedOn: '2026-10-20' }, '2026-10-25')).toBeNull();
	});
});
