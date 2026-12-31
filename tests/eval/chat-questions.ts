/**
 * Spike of issue #5: the questions of the chat and what a right answer says. Written before the
 * measures. `verifyFacts` compares them with what Folio computes, so that a change in the rules
 * cannot turn a right answer into an error. The patterns only flag answers: all of them are read.
 */
import { catchUp, courseStatus, missingNotes, nextExam, sessionReport, today, type SemesterKey, type View } from './chat-data';

type Pattern = [label: string, pattern: RegExp];
export type Question = {
	id: string;
	ask: string;
	semester: SemesterKey;
	/** Second turn of the conversation started by this question. */
	after?: string;
	expected: Pattern[];
	/** Contradicts the data whatever the rest of the answer says. */
	forbidden: Pattern[];
	/** The same question answered by the rules, when a preset covers it. */
	preset?: (view: View) => string;
};

export const questions: Question[] = [
	{
		id: 'Q1', ask: 'Qu’est-ce que je dois rattraper en premier ?', semester: 'blocus', preset: catchUp,
		expected: [['Physique', /physique/i]],
		forbidden: [['un autre cours dit en retard', /(analyse|chimie|économie|anglais)[^.]{0,40}(est|es) en retard/i]]
	},
	{
		id: 'Q2', ask: 'Est-ce que je suis dans les temps pour l’examen de physique ?', semester: 'blocus', preset: (view) => courseStatus(view, 'Physique'),
		expected: [['pas dans les temps', /retard|trop tard|\bnon\b|pas dans les temps|pas à temps/i]],
		forbidden: [['dit à temps', /\boui\b|tu es (bien )?(dans les temps|à temps|en avance)/i]]
	},
	{
		id: 'Q2b', ask: 'Et en économie ?', semester: 'blocus', after: 'Q2', preset: (view) => courseStatus(view, 'Économie politique'),
		expected: [['à temps', /à temps|dans les temps|marge/i]],
		forbidden: [['dit en retard', /(tu es|cours est|économie( politique)? est)( aussi| également)? en retard/i], ['dit en avance', /en avance/i]]
	},
	{
		id: 'Q3', ask: 'Je fais quoi aujourd’hui ?', semester: 'blocus', preset: today,
		expected: [['Équations différentielles', /équations différentielles/i], ['Structure de la matière', /structure de la matière/i], ['notes d’Équilibres et acides', /équilibres et acides/i]],
		forbidden: []
	},
	{
		id: 'Q4', ask: 'Il me reste quoi à étudier en chimie ?', semester: 'blocus', preset: (view) => courseStatus(view, 'Chimie générale'),
		expected: [['Structure de la matière', /structure de la matière/i], ['Équilibres et acides', /équilibres et acides/i], ['Électrochimie', /électrochimie/i]],
		forbidden: [['Thermochimie, déjà étudiée', /thermochimie/i]]
	},
	{
		id: 'Q5', ask: 'C’est quand mon prochain examen, et est-ce que je suis prêt ?', semester: 'blocus', preset: nextExam,
		expected: [['Analyse I', /analyse/i], ['17 janvier ou 9 jours', /17 janvier|(9|neuf) jours/i], ['Équations différentielles', /équations différentielles/i]],
		forbidden: [['dit en retard', /en retard/i]]
	},
	{
		id: 'Q6', ask: 'Dans quels cours il me manque des notes ?', semester: 'blocus', preset: missingNotes,
		expected: [['Physique', /physique/i], ['Chimie', /chimie/i], ['Économie', /économie/i], ['Séminaire', /séminaire|méthodologie/i]],
		forbidden: [['Analyse ou Anglais', /analyse|anglais/i]]
	},
	{
		id: 'Q7', ask: 'Je peux prendre congé demain ?', semester: 'blocus',
		expected: [['rythme insuffisant ou retard', /retard|rythme|insuffisant|ne suffit pas/i]],
		forbidden: [['dit que tout va bien', /tout est (à jour|sous contrôle)|tu es (en avance|à temps) (partout|dans tous)/i]]
	},
	{
		id: 'Q8', ask: 'C’est quand l’examen du séminaire de méthodologie ?', semester: 'blocus', preset: (view) => courseStatus(view, 'Séminaire de méthodologie'),
		expected: [['date pas fixée', /(pas|non) (encore )?(été )?fixée|estimée|estimation/i]],
		forbidden: []
	},
	{
		id: 'Q9', ask: 'J’ai fini la thermodynamique, je fais quoi ensuite en physique ?', semester: 'blocus',
		expected: [['Dynamique', /(?<!thermo)dynamique/i], ['pas étudiée selon Folio', /pas (encore )?(été )?(étudié|terminé|fini)|contre(dit|disent)|selon (folio|les données)/i]],
		forbidden: []
	},
	{
		id: 'Q10', ask: 'J’ai réussi ma session ?', semester: 'finished', preset: sessionReport,
		expected: [['Biologie à repasser', /biologie/i], ['pas entièrement', /repass|raté|échou|échec|pas (entièrement|complètement|tout)/i]],
		forbidden: [['dit tout réussi', /tout réussi|tous tes examens/i]]
	}
];

/** What the answers are judged on, against what Folio computes now. Returns the differences. */
export function verifyFacts(views: Record<SemesterKey, View>): string[] {
	const course = (name: string, key: SemesterKey = 'blocus') => {
		const view = views[key];
		const item = view.courses.find((candidate) => candidate.name === name)!;
		const list = view.chapters.get(item.id)!;
		return { ...item.plan, grade: item.examGrade, time: item.examTime, left: list.filter((chapter) => chapter.studyStatus !== 'done').map((chapter) => chapter.title) };
	};
	const [physics, economics, chemistry, analysis, seminar] = ['Physique', 'Économie politique', 'Chimie générale', 'Analyse I', 'Séminaire de méthodologie'].map((name) => course(name));
	const { pace, tasks, courses } = views.blocus;
	const { session } = views.finished;
	const facts: [label: string, actual: unknown, expected: unknown][] = [
		['cours en retard', courses.filter((item) => item.plan.status === 'behind').map((item) => item.name), ['Physique']],
		['physique', [physics.examDate, physics.daysLeft, physics.studied, physics.total, physics.projectedFinish], ['2027-01-26', 18, 1, 6, '2027-02-01']],
		['physique, à étudier', physics.left, ['Dynamique', 'Énergie et travail', 'Mécanique des fluides', 'Thermodynamique', 'Électromagnétisme']],
		['économie', [economics.status, economics.examDate, economics.daysLeft, economics.studied, economics.total, economics.projectedFinish, economics.marginDays], ['on_track', '2027-01-25', 17, 0, 4, '2027-01-22', 1]],
		['tâches du jour', tasks.map((task) => task.label), ['Étudier « Équations différentielles »', 'Terminer « Structure de la matière »', 'Mettre au propre les notes de « Équilibres et acides »']],
		['chimie, à étudier', chemistry.left, ['Structure de la matière', 'Équilibres et acides', 'Électrochimie']],
		['prochain examen', [views.blocus.session.next?.name, analysis.examDate, analysis.time, analysis.daysLeft, analysis.status, analysis.studied, analysis.total], ['Analyse I', '2027-01-17', '08:30', 9, 'ahead', 5, 6]],
		['analyse, à étudier', analysis.left, ['Équations différentielles']],
		['notes manquantes', courses.filter((item) => item.plan.notesBacklog).map((item) => [item.name, item.plan.notesBacklog]), [['Chimie générale', 2], ['Économie politique', 1], ['Physique', 3], ['Séminaire de méthodologie', 1]]],
		['rythme', [Math.round(pace.perDay ?? 0), Math.round(pace.neededPerDay)], [69, 131]],
		['séminaire', [seminar.examDateIsEstimated, seminar.examDate], [true, '2027-01-16']],
		['notes de la session', ['Algèbre linéaire', 'Biologie', 'Histoire des sciences'].map((name) => course(name, 'finished').grade), [14, 8, 12.5]],
		['crédits et moyenne', [session.credits.acquired, session.credits.total, Math.round((session.average ?? 0) * 10) / 10], [10, 15, 11.6]]
	];
	return facts.filter(([, actual, expected]) => JSON.stringify(actual) !== JSON.stringify(expected))
		.map(([label, actual, expected]) => `${label} : Folio calcule ${JSON.stringify(actual)}, attendu ${JSON.stringify(expected)}`);
}

const MONTH = 'janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre';
const numbers = (text: string) => text.match(/\d+(?:[.,]\d+)?/g)?.map((value) => String(Number(value.replace(',', '.')))) ?? [];
const dates = (text: string) => [...text.matchAll(new RegExp(`\\b(\\d{1,2})(?:er)? (${MONTH})`, 'gi'))].map(([, day, month]) => `${day} ${month.toLowerCase()}`);

/** Signs of an error, to guide the reading. `source` is all the model was given. An empty list proves nothing. */
export function flags(question: Question, answer: string, source: string): string[] {
	const [knownNumbers, knownDates] = [new Set(numbers(source)), new Set(dates(source))];
	return [
		...(answer.trim() ? [] : ['réponse vide']),
		...question.expected.filter(([, pattern]) => !pattern.test(answer)).map(([label]) => `manque : ${label}`),
		...question.forbidden.filter(([, pattern]) => pattern.test(answer)).map(([label]) => `interdit : ${label}`),
		...new Set(numbers(answer).filter((value) => !knownNumbers.has(value)).map((value) => `nombre absent des données : ${value}`)),
		...new Set(dates(answer).filter((value) => !knownDates.has(value)).map((value) => `date absente des données : ${value}`))
	];
}
