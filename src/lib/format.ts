import type { Axis, PaceTrend, PlanStatus, ProgressState, SemesterPhase } from './types';

const DAY_MS = 86_400_000;
const utc = (date: string) => new Date(`${date}T00:00:00.000Z`);

const longDate = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayMonth = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekdayDate = new Intl.DateTimeFormat('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const decimal = new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 1 });

export const formatLongDate = (date: string | null) => (date ? longDate.format(utc(date)) : 'Non renseignée');
export const formatDayMonth = (date: string) => dayMonth.format(utc(date));
export const formatShortDate = (date: string) => shortDate.format(utc(date));
export const formatWeekday = (date: string) => weekdayDate.format(utc(date));
export const formatNumber = (value: number) => decimal.format(value);
export const formatTime = (time: string | null) => (time ? time.replace(/^0(\d)/, '$1').replace(':', ' h ').replace(/ h 00$/, ' h') : '');

export const daysBetween = (from: string, to: string) => Math.round((utc(to).valueOf() - utc(from).valueOf()) / DAY_MS);

export function relativeDays(days: number) {
	if (days === 0) return 'aujourd’hui';
	if (days === 1) return 'demain';
	if (days === -1) return 'hier';
	return days > 0 ? `dans ${days} jours` : `il y a ${-days} jours`;
}

export const plural = (count: number, singular: string, pluralForm = `${singular}s`) => `${count} ${count === 1 ? singular : pluralForm}`;

export const axisLabels: Record<Axis, string> = { seen: 'Vu', notes: 'Notes', study: 'Étudié' };
export const axisLongLabels: Record<Axis, string> = { seen: 'Matière vue', notes: 'Notes prêtes', study: 'Étudié' };
export const stateLabels: Record<ProgressState, string> = { not_started: 'Non commencé', in_progress: 'En cours', done: 'Terminé' };
export const nextState: Record<ProgressState, ProgressState> = { not_started: 'in_progress', in_progress: 'done', done: 'not_started' };

export const phaseLabels: Record<SemesterPhase, string> = {
	upcoming: 'À venir', courses: 'Période de cours', pre_blocus: 'Pré-blocus', break: 'Blocus', exams: 'Session d’examens', finished: 'Quadrimestre terminé'
};

export const planStatusLabels: Record<PlanStatus, string> = {
	empty: 'Aucun chapitre', done: 'Tout étudié', past: 'Examen passé', exam_today: 'Examen aujourd’hui',
	ahead: 'En avance', on_track: 'À temps', behind: 'En retard', watch: 'À surveiller', measuring: 'Rythme en cours de mesure', no_pace: 'Pas encore de rythme', undated: 'Date à fixer'
};

export const planStatusTone: Record<PlanStatus, 'success' | 'warning' | 'neutral' | 'accent'> = {
	empty: 'neutral', done: 'success', past: 'neutral', exam_today: 'accent', ahead: 'success', on_track: 'success', behind: 'warning', watch: 'neutral', measuring: 'neutral', no_pace: 'neutral', undated: 'warning'
};

export const trendLabels: Record<PaceTrend, string> = { up: 'tu accélères', stable: 'stable', down: 'tu ralentis' };

/** A weight per day in the reader's unit: pages when some are known, chapters otherwise. */
export function formatPace(weight: number, inPages: boolean) {
	const value = inPages ? Math.round(weight) : Math.round(weight * 10) / 10;
	const unit = inPages ? 'page' : 'chapitre';
	return `${formatNumber(value)} ${unit}${value >= 2 ? 's' : ''}`;
}

/** Suggests a semester name and academic year from its start date (Belgian calendar). */
export function suggestSemester(startDate: string) {
	const [year, month] = startDate.split('-').map(Number);
	if (!year || !month) return null;
	const firstTerm = month >= 8 || month === 1;
	const startYear = month >= 8 ? year : year - 1;
	const academicYear = `${startYear}–${startYear + 1}`;
	return { name: `${firstTerm ? 'Q1' : 'Q2'} ${academicYear}`, academicYear };
}

/** Client preview of the server's splitLines (src/lib/server/validation.ts). */
export const splitPreview = (value: string) =>
	value.split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-–—•*·▪◦]\s+)/, '').trim()).filter(Boolean);
