export type SemesterDraft = {
	startDate: string; preBlocusStartDate: string; preBlocusEndDate: string; breakDate: string; examStartDate: string; endDate: string;
};

/** Client mirror of the server rules (src/lib/server/validation.ts). Returns field → message. */
export function semesterErrors(value: SemesterDraft): Partial<Record<keyof SemesterDraft, string>> {
	const errors: Partial<Record<keyof SemesterDraft, string>> = {};
	if (value.startDate && value.breakDate && value.startDate >= value.breakDate) errors.breakDate = 'Le blocus doit commencer après le début du quadrimestre.';
	if (Boolean(value.preBlocusStartDate) !== Boolean(value.preBlocusEndDate)) {
		errors[value.preBlocusStartDate ? 'preBlocusEndDate' : 'preBlocusStartDate'] = 'Renseigne les deux dates du pré-blocus, ou aucune.';
	} else if (value.preBlocusStartDate && value.preBlocusEndDate) {
		if (value.preBlocusStartDate > value.preBlocusEndDate) errors.preBlocusEndDate = 'La fin du pré-blocus doit suivre son début.';
		else if ((value.startDate && value.preBlocusStartDate < value.startDate) || (value.breakDate && value.preBlocusEndDate >= value.breakDate)) {
			errors.preBlocusStartDate = 'Le pré-blocus doit se situer avant le blocus.';
		}
	}
	if (value.breakDate && value.examStartDate && value.breakDate > value.examStartDate) errors.examStartDate = 'Les examens ne peuvent pas commencer avant le blocus.';
	if (value.examStartDate && value.endDate && value.examStartDate > value.endDate) errors.endDate = 'La fin doit être le jour des examens ou après.';
	return errors;
}
