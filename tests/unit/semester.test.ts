import { describe, expect, it } from 'vitest';
import { daysUntilExams, getSemesterPhase, nextPhaseDate, semesterTimeProgress, todayInTimeZone, studyPeriod } from '../../src/lib/server/domain/semester';

const dates = {
	startDate: '2026-09-14',
	breakDate: '2026-12-21',
	examStartDate: '2027-01-04',
	endDate: '2027-01-23'
};

describe('phase d’un quadrimestre', () => {
	it('respecte les frontières civiles et garde le dernier jour dans les examens', () => {
		expect(getSemesterPhase(dates, '2026-09-13')).toBe('upcoming');
		expect(getSemesterPhase(dates, '2026-09-14')).toBe('courses');
		expect(getSemesterPhase(dates, '2026-12-20')).toBe('courses');
		expect(getSemesterPhase(dates, '2026-12-21')).toBe('break');
		expect(getSemesterPhase(dates, '2027-01-04')).toBe('exams');
		expect(getSemesterPhase(dates, '2027-01-23')).toBe('exams');
		expect(getSemesterPhase(dates, '2027-01-24')).toBe('finished');
	});

	it('accepte une période de blocus vide', () => {
		expect(getSemesterPhase({ ...dates, breakDate: dates.examStartDate }, dates.examStartDate)).toBe('exams');
	});

	it('inclut le pré-blocus configuré et calcule ses transitions', () => {
		const withPreBlocus = { ...dates, preBlocusStartDate: '2026-11-30', preBlocusEndDate: '2026-12-06' };
		expect(getSemesterPhase(withPreBlocus, '2026-11-29')).toBe('courses');
		expect(getSemesterPhase(withPreBlocus, '2026-11-30')).toBe('pre_blocus');
		expect(getSemesterPhase(withPreBlocus, '2026-12-06')).toBe('pre_blocus');
		expect(getSemesterPhase(withPreBlocus, '2026-12-07')).toBe('courses');
		expect(nextPhaseDate(withPreBlocus, 'courses', '2026-11-29')).toBe('2026-11-30');
		expect(nextPhaseDate(withPreBlocus, 'pre_blocus', '2026-12-01')).toBe('2026-12-07');
		expect(nextPhaseDate(withPreBlocus, 'courses', '2026-12-07')).toBe(dates.breakDate);
	});

	it('mesure le temps écoulé sur les dates civiles et borne la progression', () => {
		expect(semesterTimeProgress(dates, dates.startDate)).toBe(0);
		expect(semesterTimeProgress(dates, dates.endDate)).toBe(100);
		expect(semesterTimeProgress(dates, '2026-09-01')).toBe(0);
		expect(semesterTimeProgress(dates, '2027-02-01')).toBe(100);
		expect(daysUntilExams(dates, '2027-01-03')).toBe(1);
		expect(daysUntilExams(dates, dates.examStartDate)).toBe(0);
		expect(daysUntilExams(dates, '2027-01-05')).toBeNull();
		expect(nextPhaseDate(dates, 'exams')).toBe('2027-01-24');
	});

	it('calcule aujourd’hui dans le fuseau configuré, y compris autour du changement de date', () => {
		expect(todayInTimeZone('Europe/Brussels', new Date('2026-10-24T22:30:00.000Z'))).toBe('2026-10-25');
		expect(todayInTimeZone('Europe/Brussels', new Date('2026-03-29T00:30:00.000Z'))).toBe('2026-03-29');
	});
});

describe('période d’étude comparable', () => {
	const dates = { startDate: '2026-09-14', preBlocusStartDate: '2026-11-02', preBlocusEndDate: '2026-11-08', breakDate: '2026-12-21', examStartDate: '2027-01-04', endDate: '2027-01-29' };
	it('réunit blocus et session, et repart de zéro à chaque changement de phase', () => {
		expect(studyPeriod(dates, '2026-10-01')).toEqual({ start: '2026-09-14', intensive: false });
		expect(studyPeriod(dates, '2026-11-05')).toEqual({ start: '2026-11-02', intensive: false });
		expect(studyPeriod(dates, '2026-11-20')).toEqual({ start: '2026-11-09', intensive: false });
		expect(studyPeriod(dates, '2026-12-26')).toEqual({ start: '2026-12-21', intensive: true });
		expect(studyPeriod(dates, '2027-01-10')).toEqual({ start: '2026-12-21', intensive: true });
	});
});
