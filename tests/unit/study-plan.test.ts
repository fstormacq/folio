import { describe, expect, it } from 'vitest';
import {
	PACE_WINDOW_DAYS,
	addDays,
	compareUrgency,
	dailyChapterLoad,
	daysBetween,
	planCourse,
	type ChapterSnapshot,
	type CoursePlanInput
} from '../../src/lib/server/domain/study-plan';

const TODAY = '2027-01-04';

function ch(over: Partial<ChapterSnapshot> = {}): ChapterSnapshot {
	return { seenStatus: 'not_started', notesStatus: 'not_started', studyStatus: 'not_started', studyCompletedOn: null, ...over };
}

function studied(on: string | null = null): ChapterSnapshot {
	return ch({ seenStatus: 'done', notesStatus: 'done', studyStatus: 'done', studyCompletedOn: on });
}

function input(over: Partial<CoursePlanInput> = {}): CoursePlanInput {
	return { chapters: [], expectedChapterCount: null, examDate: '2027-01-15', fallbackExamDate: '2027-01-10', ...over };
}

describe('planCourse', () => {
	it('signale un cours vide sans valeurs par jour', () => {
		const plan = planCourse(input(), TODAY);
		expect(plan.status).toBe('empty');
		expect(plan.total).toBe(0);
		expect(plan.percentPerDay).toBeNull();
		expect(plan.chaptersPerDay).toBeNull();
	});

	it('signale un cours entièrement étudié comme terminé', () => {
		const plan = planCourse(input({ chapters: [studied(), studied()] }), TODAY);
		expect(plan.status).toBe('done');
		expect(plan.remaining).toBe(0);
		expect(plan.percentPerDay).toBeNull();
	});

	it('signale un examen dans le passé', () => {
		const plan = planCourse(input({ chapters: [ch()], examDate: '2027-01-01' }), TODAY);
		expect(plan.status).toBe('past');
		expect(plan.daysLeft).toBe(-3);
		expect(plan.percentPerDay).toBeNull();
	});

	it('signale un examen aujourd’hui sans charge par jour', () => {
		const plan = planCourse(input({ chapters: [ch()], examDate: TODAY }), TODAY);
		expect(plan.status).toBe('exam_today');
		expect(plan.daysLeft).toBe(0);
		expect(plan.percentPerDay).toBeNull();
		expect(plan.chaptersPerDay).toBeNull();
	});

	it('utilise la date de repli quand le cours n’a pas de date d’examen', () => {
		const estimated = planCourse(input({ chapters: [ch()], examDate: null }), TODAY);
		expect(estimated.examDate).toBe('2027-01-10');
		expect(estimated.examDateIsEstimated).toBe(true);
		expect(estimated.daysLeft).toBe(6);
		const real = planCourse(input({ chapters: [ch()] }), TODAY);
		expect(real.examDate).toBe('2027-01-15');
		expect(real.examDateIsEstimated).toBe(false);
	});

	it('demande une date, sans déclarer l’examen passé, quand la date de repli est atteinte', () => {
		for (const fallbackExamDate of [TODAY, '2027-01-02']) {
			const plan = planCourse(input({ chapters: [ch()], examDate: null, fallbackExamDate }), TODAY);
			expect(plan.status).toBe('undated');
			expect(plan.chaptersPerDay).toBeNull();
		}
	});

	it('considère passé l’examen sans date d’un cours déjà noté', () => {
		expect(planCourse(input({ chapters: [ch()], examDate: null, fallbackExamDate: '2027-01-02', graded: true }), TODAY).status).toBe('past');
	});

	it('utilise le nombre de chapitres attendu quand il dépasse les chapitres listés', () => {
		const plan = planCourse(
			input({ chapters: [studied(), ch(), ch(), ch()], expectedChapterCount: 10, examDate: '2027-01-09' }),
			TODAY
		);
		expect(plan.total).toBe(10);
		expect(plan.planIncomplete).toBe(true);
		expect(plan.remaining).toBe(9);
		expect(plan.daysLeft).toBe(5);
		expect(plan.percentPerDay).toBeCloseTo(18);
		expect(plan.chaptersPerDay).toBeCloseTo(9 / 5);
	});

	it('ignore un nombre attendu inférieur aux chapitres listés', () => {
		const plan = planCourse(input({ chapters: [ch(), ch(), ch()], expectedChapterCount: 2 }), TODAY);
		expect(plan.total).toBe(3);
		expect(plan.planIncomplete).toBe(false);
	});

	it('ne donne aucun crédit à une étude en cours', () => {
		const plan = planCourse(input({ chapters: [ch({ studyStatus: 'in_progress' }), studied()] }), TODAY);
		expect(plan.studied).toBe(1);
		expect(plan.remaining).toBe(1);
	});

	it('compte uniquement les études terminées dans les 14 derniers jours, aujourd’hui inclus', () => {
		expect(PACE_WINDOW_DAYS).toBe(14);
		const plan = planCourse(
			input({
				chapters: [
					studied(TODAY),
					studied('2026-12-22'), // aujourd'hui - 13 : inclus
					studied('2026-12-21'), // aujourd'hui - 14 : exclu
					studied('2027-01-05'), // futur : exclu
					studied(null),
					ch()
				]
			}),
			TODAY
		);
		expect(plan.recentPace).toBeCloseTo(2 / 14);
	});

	it('projette la fin et indique en bonne voie quand la fin précède l’examen', () => {
		const chapters = [...Array.from({ length: 14 }, () => studied(TODAY)), ch(), ch(), ch()];
		const plan = planCourse(input({ chapters, examDate: '2027-01-10' }), TODAY);
		expect(plan.recentPace).toBe(1);
		expect(plan.projectedFinish).toBe('2027-01-06');
		expect(plan.status).toBe('on_track');
	});

	it('indique du retard quand la fin projetée n’est pas avant l’examen', () => {
		const chapters = [...Array.from({ length: 14 }, () => studied(TODAY)), ch(), ch(), ch()];
		expect(planCourse(input({ chapters, examDate: '2027-01-06' }), TODAY).status).toBe('behind');
		expect(planCourse(input({ chapters, examDate: '2027-01-05' }), TODAY).status).toBe('behind');
	});

	it('indique no_pace sans étude récente', () => {
		const plan = planCourse(input({ chapters: [studied('2026-10-01'), ch()] }), TODAY);
		expect(plan.recentPace).toBe(0);
		expect(plan.projectedFinish).toBeNull();
		expect(plan.status).toBe('no_pace');
	});

	it('compte les retards de notes et d’étude uniquement pour les chapitres vus', () => {
		const plan = planCourse(
			input({
				chapters: [
					ch({ seenStatus: 'done', notesStatus: 'not_started', studyStatus: 'not_started' }),
					ch({ seenStatus: 'done', notesStatus: 'done', studyStatus: 'in_progress' }),
					ch({ seenStatus: 'done', notesStatus: 'done', studyStatus: 'done' }),
					ch({ seenStatus: 'in_progress', notesStatus: 'not_started', studyStatus: 'not_started' }),
					ch({ seenStatus: 'not_started' })
				]
			}),
			TODAY
		);
		expect(plan.notesBacklog).toBe(1);
		expect(plan.studyBacklog).toBe(2);
	});
});

describe('compareUrgency', () => {
	const exam = (date: string, chapters: ChapterSnapshot[]) => planCourse(input({ chapters, examDate: date }), TODAY);

	it('place l’examen du jour en premier, puis la plus forte charge, puis les cours inactifs', () => {
		const today = exam(TODAY, [ch()]);
		const heavy = exam('2027-01-06', [ch(), ch()]); // 50 %/jour
		const light = exam('2027-01-14', [ch(), ch()]); // 5 %/jour
		const done = exam('2027-01-10', [studied()]);
		const empty = exam('2027-01-10', []);
		const past = exam('2027-01-01', [ch()]);
		const sorted = [past, empty, done, light, heavy, today].sort(compareUrgency);
		expect(sorted).toEqual([today, heavy, light, done, empty, past]);
	});

	it('départage à charge égale par le nombre de jours restants', () => {
		const a = exam('2027-01-06', [ch(), ch()]);
		const b = exam('2027-01-06', [ch()]);
		expect(a.percentPerDay).toBeCloseTo(b.percentPerDay!);
		expect(compareUrgency(a, b)).toBe(0);
		const near = exam('2027-01-05', [ch()]);
		const far = exam('2027-01-09', [ch(), ch(), ch(), ch(), ch()]);
		expect(near.percentPerDay).toBeCloseTo(100);
		expect(far.percentPerDay).toBeCloseTo(20);
		expect(compareUrgency(near, far)).toBeLessThan(0);
	});
});

describe('dailyChapterLoad', () => {
	it('additionne les chapitres par jour des cours actifs', () => {
		const plans = [
			planCourse(input({ chapters: [ch(), ch()], examDate: '2027-01-06' }), TODAY), // 1/jour
			planCourse(input({ chapters: [ch(), ch(), ch()], examDate: '2027-01-07' }), TODAY), // 1/jour
			planCourse(input({ chapters: [studied()] }), TODAY)
		];
		expect(dailyChapterLoad(plans)).toBeCloseTo(2);
		expect(dailyChapterLoad([])).toBe(0);
	});
});

describe('addDays et daysBetween', () => {
	it('franchit les limites de mois, d’année et d’année bissextile', () => {
		expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
		expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
		expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
		expect(addDays('2027-01-04', 0)).toBe('2027-01-04');
	});

	it('calcule les écarts de jours, y compris négatifs', () => {
		expect(daysBetween('2027-01-04', '2027-01-04')).toBe(0);
		expect(daysBetween('2027-01-31', '2027-02-01')).toBe(1);
		expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
		expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
		expect(daysBetween('2027-02-28', '2027-03-01')).toBe(1);
		expect(daysBetween('2027-01-10', '2027-01-04')).toBe(-6);
		expect(daysBetween('2026-01-01', '2027-01-01')).toBe(365);
	});
});
