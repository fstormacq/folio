import { describe, expect, it } from 'vitest';
import {
	addDays,
	compareUrgency,
	daysBetween,
	planCourse,
	planSemester,
	revisionDaysAfter,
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
		// 5 jours avant l'examen, dont 2 de révision.
		expect(plan.percentPerDay).toBeCloseTo(30);
		expect(plan.chaptersPerDay).toBeCloseTo(3);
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
		const far = exam('2027-01-11', [ch(), ch(), ch(), ch(), ch()]);
		expect(near.percentPerDay).toBeCloseTo(100);
		expect(far.percentPerDay).toBeCloseTo(20);
		expect(compareUrgency(near, far)).toBeLessThan(0);
	});
});

describe('planSemester', () => {
	const BLOCUS = { start: '2026-12-21', intensive: true };
	const done = (from: string, to = from): ChapterSnapshot => ({ ...studied(to), studyStartedOn: from });
	const course = (examDate: string | null, chapters: ChapterSnapshot[], over: Partial<CoursePlanInput> = {}) => input({ examDate, chapters, fallbackExamDate: '2027-01-11', ...over });
	const left = (count: number) => Array.from({ length: count }, () => ch());
	const back = (days: number) => addDays(TODAY, -days);
	/** One chapter finished on each of the last `days` days, today excluded. */
	const daily = (days: number, perDay = 1) => Array.from({ length: days * perDay }, (_, index) => done(back(1 + Math.floor(index / perDay))));

	it('ignore le rythme lent d’avant le blocus', () => {
		const slowTerm = [done('2026-10-05'), done('2026-11-02'), done('2026-12-01')];
		const { plans, pace } = planSemester([course('2027-01-15', [...slowTerm, ...daily(4, 2), ...left(6)])], TODAY, { start: back(4), intensive: true });
		expect(pace).toMatchObject({ perDay: 2, days: 4 });
		expect(plans[0].projectedFinish).toBe('2027-01-06');
		expect(plans[0].status).toBe('ahead');
	});

	it('mesure le rythme sur tous les cours : un cours laissé de côté n’est pas à l’arrêt', () => {
		const { plans } = planSemester([course('2027-01-12', daily(7)), course('2027-01-22', left(6))], TODAY, BLOCUS);
		expect(plans[1].recentlyStudied).toBe(0);
		expect(plans[1].status).toBe('ahead');
	});

	it('étudie l’examen le plus proche d’abord et signale le cours qui ne tient pas', () => {
		const { plans } = planSemester([course('2027-01-20', left(9)), course('2027-01-12', [...daily(7), ...left(6)])], TODAY, BLOCUS);
		// 6 chapitres du 4 au 9, puis révision les 10 et 11, examen le 12.
		expect(plans[1]).toMatchObject({ projectedFinish: '2027-01-09', marginDays: 0, status: 'on_track', studyDeadline: '2027-01-10' });
		// Restent les 13 à 17, soit 5 chapitres sur 9 avant la révision du 18.
		expect(plans[0]).toMatchObject({ status: 'behind', studyDeadline: '2027-01-18' });
		expect(plans[0].marginDays).toBeLessThan(0);
	});

	it('n’impute pas aux cours suivants ce qui reste après un examen', () => {
		const { plans } = planSemester([course('2027-01-06', [...daily(7), ...left(50)]), course('2027-01-20', left(3))], TODAY, BLOCUS);
		expect(plans[0].status).toBe('behind');
		expect(plans[1].projectedFinish).toBe('2027-01-09');
	});

	it('réserve 0 à 2 jours de révision selon l’écart avec l’examen précédent', () => {
		expect(revisionDaysAfter(null, '2027-01-12')).toBe(2);
		expect(['2027-01-13', '2027-01-14', '2027-01-16', '2027-01-17'].map((date) => revisionDaysAfter('2027-01-12', date))).toEqual([0, 1, 1, 2]);
		const plan = planSemester([course('2027-01-06', left(1))], TODAY, BLOCUS).plans[0];
		expect(plan).toMatchObject({ studyDeadline: TODAY, revisionTime: true });
	});

	it('attend 3 jours avant de donner un verdict', () => {
		const at = (days: number) => planSemester([course('2027-01-15', [...daily(days), ...left(3)])], TODAY, { start: back(days), intensive: true });
		expect(at(2).plans[0].status).toBe('measuring');
		expect(at(2).pace.perDay).toBeNull();
		expect(at(3).plans[0].status).toBe('ahead');
	});

	it('ne compte aujourd’hui qu’une fois un chapitre terminé', () => {
		expect(planSemester([course('2027-01-15', [...daily(4), ...left(3)])], TODAY, { start: back(4), intensive: true }).pace).toMatchObject({ perDay: 1, days: 4 });
		expect(planSemester([course('2027-01-15', [...daily(4), done(TODAY), ...left(3)])], TODAY, { start: back(4), intensive: true }).pace).toMatchObject({ perDay: 1, days: 5 });
	});

	it('répartit un gros chapitre sur ses jours d’étude, 7 au maximum', () => {
		const pace = (chapter: ChapterSnapshot) => planSemester([course('2027-01-15', [chapter, ...left(1)], { weights: [140, 10] })], TODAY, BLOCUS).pace;
		expect(pace(done(back(4), back(1)))).toMatchObject({ days: 7, perDay: 20, trend: 'up' });
		expect(pace(done('2026-10-01', back(1)))).toMatchObject({ days: 7, perDay: 20, trend: 'stable' });
	});

	it('ne compte pas les jours d’examen et de révision comme des jours perdus', () => {
		// Examen hier, révision les 2 jours d'avant ; 4 chapitres les 4 jours précédents.
		const past = course(back(1), [4, 5, 6, 7].map((days) => done(back(days))));
		expect(planSemester([past, course('2027-01-20', left(4))], TODAY, BLOCUS).pace.perDay).toBeCloseTo(4 / 7);
		expect(planSemester([past, course('2027-01-20', left(4))], TODAY, { start: back(7), intensive: true }).pace).toMatchObject({ days: 4, perDay: 1 });
	});

	it('utilise le poids, pas le nombre de chapitres', () => {
		const { plans, pace } = planSemester([course('2027-01-15', [done(back(1)), ch()], { weights: [20, 180] })], TODAY, BLOCUS);
		expect(plans[0].percentPerDay).toBeCloseTo(90 / 9);
		expect(pace.neededPerDay).toBeCloseTo(180 / 9);
		expect(plans[0].status).toBe('behind');
	});

	it('parle de surveiller, pas de retard, pendant les cours ou sans date fixée', () => {
		const slow = [done(back(1)), ...left(30)];
		expect(planSemester([course('2027-01-15', slow)], TODAY, { ...BLOCUS, intensive: false }).plans[0].status).toBe('watch');
		expect(planSemester([course(null, slow)], TODAY, BLOCUS).plans[0].status).toBe('watch');
		expect(planSemester([course('2027-01-15', slow)], TODAY, BLOCUS).plans[0].status).toBe('behind');
	});

	it('donne la tendance et l’absence de rythme', () => {
		const trend = (ages: number[]) => planSemester([course('2027-01-15', [...ages.map((days) => done(back(days))), ch()])], TODAY, BLOCUS).pace.trend;
		expect(trend([1, 2, 3, 3, 7])).toBe('up');
		expect(trend([1, 2, 3, 4, 5, 6, 7])).toBe('stable');
		expect(trend([5, 6, 6, 7])).toBe('down');
		expect(planSemester([course('2027-01-15', left(2))], TODAY, BLOCUS)).toMatchObject({ pace: { perDay: 0, trend: null }, plans: [{ status: 'no_pace', projectedFinish: null }] });
	});

	it('cumule les cours pour le rythme nécessaire', () => {
		// 3 avant le 8 (4 jours), puis 9 au total avant le 14 (4 + 3 jours).
		const { pace } = planSemester([course('2027-01-10', left(3)), course('2027-01-16', left(6))], TODAY, BLOCUS);
		expect(pace.neededPerDay).toBeCloseTo(9 / 7);
		// Un cours sans date s'ajoute au total, sans être dû au début de la session.
		const undated = planSemester([course('2027-01-10', left(3)), course('2027-01-16', left(6)), course(null, left(5), { fallbackExamDate: '2027-01-06' })], TODAY, BLOCUS);
		expect(undated.pace.neededPerDay).toBeCloseTo(14 / 7);
		expect([...undated.plans].sort(compareUrgency).at(-1)!.examDateIsEstimated).toBe(true);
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
