import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, real, sqliteTable, text, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

const stateCheck = (column: 'seen_status' | 'notes_status' | 'study_status') =>
	check(`${column}_valid`, sql`${sql.raw(column)} in ('not_started', 'in_progress', 'done')`);

export const users = sqliteTable('users', {
	id: text('id').primaryKey(),
	username: text('username').notNull().unique(),
	passwordHash: text('password_hash').notNull(),
	passwordSalt: text('password_salt').notNull(),
	role: text('role', { enum: ['admin', 'user'] }).notNull().default('user'),
	isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
	activeSemesterId: text('active_semester_id').references((): AnySQLiteColumn => semesters.id, { onDelete: 'set null' }),
	createdAt: text('created_at').notNull()
}, (table) => [
	check('user_role_valid', sql`${table.role} in ('admin', 'user')`),
	check('user_active_boolean', sql`${table.isActive} in (0, 1)`),
	check('user_name_nonempty', sql`length(trim(${table.username})) > 0`)
]);

export const semesters = sqliteTable('semesters', {
	id: text('id').primaryKey(),
	userId: text('user_id').notNull().references((): AnySQLiteColumn => users.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	academicYear: text('academic_year'),
	startDate: text('start_date').notNull(),
	preBlocusStartDate: text('pre_blocus_start_date'),
	preBlocusEndDate: text('pre_blocus_end_date'),
	breakDate: text('break_date').notNull(),
	examStartDate: text('exam_start_date').notNull(),
	endDate: text('end_date').notNull(),
	isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
	createdAt: text('created_at').notNull(),
	updatedAt: text('updated_at').notNull()
	},
	(table) => [
	index('semesters_user_start_idx').on(table.userId, table.startDate),
	check('semester_name_nonempty', sql`length(trim(${table.name})) > 0`),
	check('semester_dates_ordered', sql`${table.startDate} < ${table.breakDate} and ${table.breakDate} <= ${table.examStartDate} and ${table.examStartDate} <= ${table.endDate}`),
	check(
		'semester_pre_blocus_ordered',
		sql`(${table.preBlocusStartDate} is null and ${table.preBlocusEndDate} is null) or (${table.preBlocusStartDate} is not null and ${table.preBlocusEndDate} is not null and ${table.startDate} <= ${table.preBlocusStartDate} and ${table.preBlocusStartDate} <= ${table.preBlocusEndDate} and ${table.preBlocusEndDate} < ${table.breakDate})`
	)
]);

export const courses = sqliteTable(
	'courses',
	{
		id: text('id').primaryKey(),
		semesterId: text('semester_id')
			.notNull()
			.references(() => semesters.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		universityCode: text('university_code'),
		description: text('description'),
		credits: real('credits'),
		position: integer('position').notNull().default(0),
		examDate: text('exam_date'),
		examTime: text('exam_time'),
		expectedChapterCount: integer('expected_chapter_count'),
		examGrade: real('exam_grade'),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(table) => [
		index('courses_semester_position_idx').on(table.semesterId, table.position),
		check('course_name_nonempty', sql`length(trim(${table.name})) > 0`),
		check('course_credits_nonnegative', sql`${table.credits} is null or ${table.credits} >= 0`),
		check('course_position_nonnegative', sql`${table.position} >= 0`)
	]
);

export const chapters = sqliteTable(
	'chapters',
	{
		id: text('id').primaryKey(),
		courseId: text('course_id')
			.notNull()
			.references(() => courses.id, { onDelete: 'cascade' }),
		title: text('title').notNull(),
		description: text('description'),
		position: integer('position').notNull().default(0),
		pages: integer('pages'),
		effort: real('effort').notNull().default(1),
		seenStatus: text('seen_status', { enum: ['not_started', 'in_progress', 'done'] })
			.notNull()
			.default('not_started'),
		seenStartedOn: text('seen_started_on'),
		seenCompletedOn: text('seen_completed_on'),
		notesStatus: text('notes_status', { enum: ['not_started', 'in_progress', 'done'] })
			.notNull()
			.default('not_started'),
		notesStartedOn: text('notes_started_on'),
		notesCompletedOn: text('notes_completed_on'),
		studyStatus: text('study_status', { enum: ['not_started', 'in_progress', 'done'] })
			.notNull()
			.default('not_started'),
		studyStartedOn: text('study_started_on'),
		studyCompletedOn: text('study_completed_on'),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(table) => [
		index('chapters_course_position_idx').on(table.courseId, table.position),
		check('chapter_title_nonempty', sql`length(trim(${table.title})) > 0`),
		check('chapter_pages_valid', sql`${table.pages} is null or (${table.pages} >= 1 and ${table.pages} <= 5000)`),
		check('chapter_effort_valid', sql`${table.effort} > 0 and ${table.effort} <= 4`),
		check('chapter_position_nonnegative', sql`${table.position} >= 0`),
		stateCheck('seen_status'),
		stateCheck('notes_status'),
		stateCheck('study_status'),
		check('seen_done_has_date', sql`${table.seenStatus} != 'done' or ${table.seenCompletedOn} is not null`),
		check('notes_done_has_date', sql`${table.notesStatus} != 'done' or ${table.notesCompletedOn} is not null`),
		check('study_done_has_date', sql`${table.studyStatus} != 'done' or ${table.studyCompletedOn} is not null`),
		check(
			'seen_dates_ordered',
			sql`${table.seenStartedOn} is null or ${table.seenCompletedOn} is null or ${table.seenStartedOn} <= ${table.seenCompletedOn}`
		),
		check(
			'notes_dates_ordered',
			sql`${table.notesStartedOn} is null or ${table.notesCompletedOn} is null or ${table.notesStartedOn} <= ${table.notesCompletedOn}`
		),
		check(
			'study_dates_ordered',
			sql`${table.studyStartedOn} is null or ${table.studyCompletedOn} is null or ${table.studyStartedOn} <= ${table.studyCompletedOn}`
		)
	]
);

export const sessions = sqliteTable(
	'sessions',
	{
		tokenHash: text('token_hash').primaryKey(),
		userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
		expiresAt: text('expires_at').notNull(),
		createdAt: text('created_at').notNull()
	},
	(table) => [index('sessions_expires_idx').on(table.expiresAt), index('sessions_user_id_idx').on(table.userId)]
);

export const loginAttempts = sqliteTable('login_attempts', {
	username: text('username').notNull(),
	address: text('address').notNull(),
	failures: integer('failures').notNull().default(0),
	updatedAt: text('updated_at').notNull()
}, (table) => [
	primaryKey({ columns: [table.username, table.address] }),
	check('login_failures_nonnegative', sql`${table.failures} >= 0`)
]);

export const appSettings = sqliteTable('app_settings', {
	key: text('key').primaryKey(),
	valueJson: text('value_json').notNull(),
	updatedAt: text('updated_at').notNull()
});

export const aiInsights = sqliteTable('ai_insights', {
	userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
	kind: text('kind', { enum: ['session', 'course', 'day'] }).notNull(),
	subjectId: text('subject_id').notNull(),
	inputHash: text('input_hash').notNull(),
	model: text('model').notNull(),
	contentJson: text('content_json').notNull(),
	createdAt: text('created_at').notNull()
}, (table) => [
	primaryKey({ columns: [table.userId, table.kind, table.subjectId] }),
	check('ai_insight_kind_valid', sql`${table.kind} in ('session', 'course', 'day')`)
]);

export const schema = { users, semesters, courses, chapters, sessions, loginAttempts, appSettings, aiInsights };
