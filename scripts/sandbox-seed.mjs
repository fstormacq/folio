/**
 * Fictional data for `npm run dev`. Every date is relative to `today`, so that the three
 * semesters always show a blocus in progress, a teaching period and a finished session.
 */
import { randomUUID } from 'node:crypto';

export const SANDBOX_USERNAME = 'sandbox';

/** Civil date in the time zone of the application. */
export function civilToday(timeZone = process.env.APP_TIMEZONE || 'Europe/Brussels', now = new Date()) {
	const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
		.formatToParts(now).map(({ type, value }) => [type, value]));
	return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * One chapter, "title | pages | effort" (some courses have none, to show the estimates). Ages are in days before today; null means "not started".
 * `study` is [started, completed]; a null completion means "in progress".
 */
const ch = (line, seen = null, notes = null, study = null) => {
	const [title, pages, effort] = line.split(' | ');
	return { title, pages: pages ? Number(pages) : null, effort: effort ? Number(effort) : 1, seen, notes, study };
};

const semesters = [
	{
		name: 'Bac à sable · blocus', active: true,
		dates: { start: -95, preStart: -50, preEnd: -46, break: -6, exams: 8, end: 30 },
		courses: [
			{
				name: 'Analyse I', code: 'MATH-101', credits: 6, exam: 9, time: '08:30',
				chapters: [
					ch('Nombres réels et suites | 35', 90, 85, [40, 38]), ch('Limites et continuité | 30', 80, 74, [30, 28]),
					ch('Dérivées | 40', 70, 66, [6, 5]), ch('Intégrales | 45 | 1.5', 60, 50, [4, 3]),
					ch('Séries | 30 | 1.5', 40, 30, [2, 1]), ch('Équations différentielles | 35 | 2', 20, 12)
				]
			},
			{
				name: 'Chimie générale', code: 'CHIM-110', credits: 5, exam: 13, time: '14:00',
				chapters: [
					ch('Introduction et unités | 20 | 0.5', 88, 80, [35, 35]), ch('Structure de la matière | 60', 75, 70, [2, null]),
					ch('Thermochimie | 200', 55, 45, [6, 4]), ch('Équilibres et acides | 70 | 1.5', 35, null), ch('Électrochimie | 20', 15, null)
				]
			},
			{
				name: 'Économie politique', code: 'ECON-120', credits: 4, exam: 17, time: '09:00',
				chapters: [
					ch('Offre et demande | 25 | 0.75', 86, 80), ch('Théorie du consommateur | 40', 64, 60),
					ch('Marchés et concurrence | 35', 43, 40), ch('Macroéconomie | 200 | 1.5', 18, null)
				]
			},
			{
				name: 'Physique', code: 'PHYS-101', credits: 6, exam: 18, time: '08:30',
				chapters: [
					ch('Cinématique | 40', 85, 80, [33, 31]), ch('Dynamique | 55 | 1.5', 70, 61), ch('Énergie et travail | 45', 55, 50),
					ch('Mécanique des fluides | 60 | 1.5', 40, null), ch('Thermodynamique | 80 | 2', 25, null), ch('Électromagnétisme | 90 | 2', 12, null)
				]
			},
			{
				name: 'Anglais scientifique', code: 'LANG-105', credits: 3, exam: 24, time: '10:00',
				chapters: [ch('Vocabulary', 80, 80, [36, 35]), ch('Academic writing', 45, 45, [25, 24]), ch('Oral presentation', 20, 20, [6, 6])]
			},
			{
				name: 'Séminaire de méthodologie', code: null, credits: 2, exam: null, time: null, expected: 4,
				chapters: [ch('Recherche documentaire', 60, 55), ch('Citer ses sources', 30, null)]
			},
			{ name: 'Philosophie', code: 'PHIL-100', credits: 3, exam: 27, time: null, chapters: [] }
		]
	},
	{
		name: 'Bac à sable · cours',
		dates: { start: -40, break: 45, exams: 59, end: 80 },
		courses: [
			{
				name: 'Algorithmique', code: 'INFO-201', credits: 6, exam: 61, time: '08:30', expected: 8,
				chapters: [ch('Complexité | 25', 38, 36, [30, 28]), ch('Tris | 30', 30, 27, [15, 12]), ch('Arbres | 40 | 1.5', 20, 14, [5, 3]), ch('Graphes | 45 | 1.5', 6, null), ch('Programmation dynamique')]
			},
			{
				name: 'Statistiques', code: 'MATH-210', credits: 5, exam: 66, time: '14:00',
				chapters: [ch('Statistique descriptive', 35, 30), ch('Probabilités', 22, null), ch('Lois usuelles', 8, null), ch('Estimation'), ch('Tests d’hypothèse')]
			},
			{ name: 'Droit', code: 'DROI-200', credits: 4, exam: null, time: null, chapters: [ch('Sources du droit', 33, 30, [20, 20]), ch('Contrats', 12, 9), ch('Responsabilité')] }
		]
	},
	{
		name: 'Bac à sable · terminé',
		dates: { start: -300, break: -205, exams: -190, end: -165 },
		courses: [
			{ name: 'Algèbre linéaire', code: 'MATH-102', credits: 6, exam: -188, time: '08:30', grade: 14, chapters: [ch('Espaces vectoriels', 290, 280, [204, 200]), ch('Matrices', 270, 260, [199, 196]), ch('Valeurs propres', 240, 230, [195, 191])] },
			{ name: 'Biologie', code: 'BIOL-101', credits: 5, exam: -180, time: '14:00', grade: 8, chapters: [ch('La cellule', 285, 270, [187, 185]), ch('Génétique', 250, 240, [184, 182]), ch('Écologie', 220, null)] },
			{ name: 'Histoire des sciences', code: 'HIST-110', credits: 4, exam: -172, time: '09:00', grade: 12.5, chapters: [ch('Antiquité', 280, 275, [179, 177]), ch('Révolution scientifique', 240, 235, [176, 174])] }
		]
	}
];

/** Fills an empty, migrated database. */
export function seedSandbox(database, today) {
	const day = (offset) => (offset === null || offset === undefined ? null : new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10));
	const ago = (days) => (days === null ? null : day(-days));
	const now = new Date().toISOString();
	const insert = (table, row) => {
		const keys = Object.keys(row);
		database.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((key) => `@${key}`).join(', ')})`).run(row);
	};

	database.transaction(() => {
		const userId = randomUUID();
		// The hash matches no password: the only way in is the automatic sign-in of the sandbox.
		insert('users', { id: userId, username: SANDBOX_USERNAME, password_hash: '00', password_salt: '00', role: 'admin', is_active: 1, active_semester_id: null, created_at: now });
		insert('app_settings', { key: 'ai', value_json: JSON.stringify({ enabled: true, keepAlive: '5m' }), updated_at: now });

		for (const semester of semesters) {
			const semesterId = randomUUID();
			const { dates } = semester;
			insert('semesters', {
				id: semesterId, user_id: userId, name: semester.name, academic_year: null, start_date: day(dates.start),
				pre_blocus_start_date: day(dates.preStart), pre_blocus_end_date: day(dates.preEnd),
				break_date: day(dates.break), exam_start_date: day(dates.exams), end_date: day(dates.end), is_archived: 0, created_at: now, updated_at: now
			});
			if (semester.active) database.prepare('UPDATE users SET active_semester_id = ? WHERE id = ?').run(semesterId, userId);
			semester.courses.forEach((course, position) => {
				const courseId = randomUUID();
				insert('courses', {
					id: courseId, semester_id: semesterId, name: course.name, university_code: course.code, description: null, credits: course.credits, position,
					exam_date: day(course.exam), exam_time: course.time, expected_chapter_count: course.expected ?? null, exam_grade: course.grade ?? null, created_at: now, updated_at: now
				});
				course.chapters.forEach((chapter, index) => {
					const [studyStart, studyEnd] = chapter.study ?? [null, null];
					insert('chapters', {
						id: randomUUID(), course_id: courseId, title: chapter.title, description: null, position: index, pages: chapter.pages, effort: chapter.effort,
						seen_status: chapter.seen === null ? 'not_started' : 'done', seen_started_on: ago(chapter.seen), seen_completed_on: ago(chapter.seen),
						notes_status: chapter.notes === null ? 'not_started' : 'done', notes_started_on: ago(chapter.notes), notes_completed_on: ago(chapter.notes),
						study_status: studyStart === null ? 'not_started' : studyEnd === null ? 'in_progress' : 'done', study_started_on: ago(studyStart), study_completed_on: ago(studyEnd),
						created_at: now, updated_at: now
					});
				});
			});
		}
	})();
}
