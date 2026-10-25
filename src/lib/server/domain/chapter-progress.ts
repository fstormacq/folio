import type { ProgressState } from '../validation';

export type AxisDates = { startedOn: string | null; completedOn: string | null };

export function validateAxisDates(dates: AxisDates, today: string): 'future' | 'order' | null {
	if ((dates.startedOn && dates.startedOn > today) || (dates.completedOn && dates.completedOn > today)) return 'future';
	if (dates.startedOn && dates.completedOn && dates.startedOn > dates.completedOn) return 'order';
	return null;
}

export function updateAxisProgress(
	currentStatus: ProgressState,
	currentDates: AxisDates,
	targetStatus: ProgressState,
	submittedDates: AxisDates,
	today: string
): AxisDates {
	if (targetStatus === 'not_started') return { startedOn: null, completedOn: null };

	let startedOn = submittedDates.startedOn;
	let completedOn = submittedDates.completedOn;

	if (targetStatus === 'in_progress') {
		if (currentStatus === 'done') completedOn = null;
		if (currentStatus !== 'in_progress' && !startedOn) startedOn = today;
	}

	if (targetStatus === 'done' && !completedOn) completedOn = currentDates.completedOn ?? today;

	return { startedOn, completedOn };
}
