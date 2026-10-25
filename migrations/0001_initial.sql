CREATE TABLE semesters (
	id TEXT PRIMARY KEY NOT NULL,
	name TEXT NOT NULL CHECK (length(trim(name)) > 0),
	academic_year TEXT,
	start_date TEXT NOT NULL,
	break_date TEXT NOT NULL,
	exam_start_date TEXT NOT NULL,
	end_date TEXT NOT NULL,
	is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	CHECK (start_date < break_date AND break_date <= exam_start_date AND exam_start_date <= end_date)
);

CREATE TABLE courses (
	id TEXT PRIMARY KEY NOT NULL,
	semester_id TEXT NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
	name TEXT NOT NULL CHECK (length(trim(name)) > 0),
	university_code TEXT,
	description TEXT,
	credits REAL CHECK (credits IS NULL OR credits >= 0),
	position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);
CREATE INDEX courses_semester_position_idx ON courses(semester_id, position);

CREATE TABLE chapters (
	id TEXT PRIMARY KEY NOT NULL,
	course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
	title TEXT NOT NULL CHECK (length(trim(title)) > 0),
	description TEXT,
	position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
	seen_status TEXT NOT NULL DEFAULT 'not_started' CHECK (seen_status IN ('not_started', 'in_progress', 'done')),
	seen_started_on TEXT,
	seen_completed_on TEXT,
	notes_status TEXT NOT NULL DEFAULT 'not_started' CHECK (notes_status IN ('not_started', 'in_progress', 'done')),
	notes_started_on TEXT,
	notes_completed_on TEXT,
	study_status TEXT NOT NULL DEFAULT 'not_started' CHECK (study_status IN ('not_started', 'in_progress', 'done')),
	study_started_on TEXT,
	study_completed_on TEXT,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	CHECK (seen_status != 'done' OR seen_completed_on IS NOT NULL),
	CHECK (notes_status != 'done' OR notes_completed_on IS NOT NULL),
	CHECK (study_status != 'done' OR study_completed_on IS NOT NULL),
	CHECK (seen_started_on IS NULL OR seen_completed_on IS NULL OR seen_started_on <= seen_completed_on),
	CHECK (notes_started_on IS NULL OR notes_completed_on IS NULL OR notes_started_on <= notes_completed_on),
	CHECK (study_started_on IS NULL OR study_completed_on IS NULL OR study_started_on <= study_completed_on)
);
CREATE INDEX chapters_course_position_idx ON chapters(course_id, position);

CREATE TABLE owner (
	id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
	username TEXT NOT NULL UNIQUE COLLATE NOCASE,
	password_hash TEXT NOT NULL,
	password_salt TEXT NOT NULL,
	active_semester_id TEXT REFERENCES semesters(id) ON DELETE SET NULL,
	created_at TEXT NOT NULL
);

CREATE TABLE sessions (
	token_hash TEXT PRIMARY KEY NOT NULL,
	expires_at TEXT NOT NULL,
	created_at TEXT NOT NULL
);
CREATE INDEX sessions_expires_idx ON sessions(expires_at);

CREATE TABLE login_attempts (
	username TEXT PRIMARY KEY NOT NULL COLLATE NOCASE,
	failures INTEGER NOT NULL DEFAULT 0 CHECK (failures >= 0),
	locked_until TEXT
);
