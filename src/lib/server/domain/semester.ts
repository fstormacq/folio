export type SemesterDates = {
	startDate: string;
	preBlocusStartDate?: string | null;
	preBlocusEndDate?: string | null;
	breakDate: string;
	examStartDate: string;
	endDate: string;
};

export type SemesterPhase = 'upcoming' | 'courses' | 'pre_blocus' | 'break' | 'exams' | 'finished';

function civilDayNumber(value: string): number {
	const [yearValue, month, day] = value.split('-').map(Number);
	const year = yearValue - (month <= 2 ? 1 : 0);
	const era = Math.floor(year / 400);
	const yearOfEra = year - era * 400;
	const adjustedMonth = month + (month > 2 ? -3 : 9);
	const dayOfYear = Math.floor((153 * adjustedMonth + 2) / 5) + day - 1;
	const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
	return era * 146_097 + dayOfEra;
}

export function semesterTimeProgress(semester: SemesterDates, today: string): number {
	const totalDays = civilDayNumber(semester.endDate) - civilDayNumber(semester.startDate);
	const elapsedDays = civilDayNumber(today) - civilDayNumber(semester.startDate);
	return Math.max(0, Math.min(100, (elapsedDays / totalDays) * 100));
}

export function daysUntilExams(semester: SemesterDates, today: string): number | null {
	return today <= semester.examStartDate
		? civilDayNumber(semester.examStartDate) - civilDayNumber(today)
		: null;
}

function nextCivilDay(date: string): string {
	const [year, month, day] = date.split('-').map(Number);
	const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
	const monthLengths = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
	if (day < monthLengths[month - 1]) return `${date.slice(0, 8)}${String(day + 1).padStart(2, '0')}`;
	if (month < 12) return `${date.slice(0, 5)}${String(month + 1).padStart(2, '0')}-01`;
	return `${String(year + 1).padStart(4, '0')}-01-01`;
}

export function nextPhaseDate(semester: SemesterDates, phase: SemesterPhase, today?: string): string | null {
	switch (phase) {
		case 'upcoming': return semester.startDate;
		case 'courses':
			return semester.preBlocusStartDate && today && today < semester.preBlocusStartDate
				? semester.preBlocusStartDate
				: semester.breakDate;
		case 'pre_blocus': return semester.preBlocusEndDate ? nextCivilDay(semester.preBlocusEndDate) : semester.breakDate;
		case 'break': return semester.examStartDate;
		case 'exams': return nextCivilDay(semester.endDate);
		case 'finished': return null;
	}
}

export function getSemesterPhase(semester: SemesterDates, today: string): SemesterPhase {
	if (today < semester.startDate) return 'upcoming';
	if (semester.preBlocusStartDate && semester.preBlocusEndDate && today >= semester.preBlocusStartDate && today <= semester.preBlocusEndDate) return 'pre_blocus';
	if (today < semester.breakDate) return 'courses';
	if (today < semester.examStartDate) return 'break';
	if (today <= semester.endDate) return 'exams';
	return 'finished';
}

/**
 * The period whose study pace is comparable with today's: blocus and exam session count as one.
 * `intensive` is true there, when a slow pace means a real delay.
 */
export function studyPeriod(semester: SemesterDates, today: string): { start: string; intensive: boolean } {
	const phase = getSemesterPhase(semester, today);
	if (phase === 'break' || phase === 'exams') return { start: semester.breakDate, intensive: true };
	if (phase === 'pre_blocus') return { start: semester.preBlocusStartDate!, intensive: false };
	const afterPreBlocus = semester.preBlocusEndDate && today > semester.preBlocusEndDate ? nextCivilDay(semester.preBlocusEndDate) : null;
	return { start: afterPreBlocus ?? semester.startDate, intensive: false };
}

export function todayInTimeZone(timeZone = process.env.APP_TIMEZONE || 'Europe/Brussels', now = new Date()): string {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(now);
	const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
	return `${values.year}-${values.month}-${values.day}`;
}
