CREATE TABLE users (
	id TEXT PRIMARY KEY NOT NULL,
	username TEXT NOT NULL COLLATE NOCASE UNIQUE,
	password_hash TEXT NOT NULL,
	password_salt TEXT NOT NULL,
	role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
	is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
	active_semester_id TEXT REFERENCES semesters(id) ON DELETE SET NULL,
	created_at TEXT NOT NULL,
	CHECK (length(trim(username)) > 0)
);

INSERT INTO users (id, username, password_hash, password_salt, role, is_active, active_semester_id, created_at)
SELECT 'legacy-owner', username, password_hash, password_salt, 'admin', 1, active_semester_id, created_at
FROM owner WHERE id = 1;

ALTER TABLE semesters ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
UPDATE semesters SET user_id = 'legacy-owner'
WHERE EXISTS (SELECT 1 FROM users WHERE id = 'legacy-owner');
CREATE INDEX semesters_user_start_idx ON semesters(user_id, start_date DESC);

ALTER TABLE sessions ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
UPDATE sessions SET user_id = 'legacy-owner'
WHERE EXISTS (SELECT 1 FROM users WHERE id = 'legacy-owner');
CREATE INDEX sessions_user_id_idx ON sessions(user_id);

CREATE TRIGGER semesters_require_user_insert
BEFORE INSERT ON semesters
WHEN NEW.user_id IS NULL
BEGIN
	SELECT RAISE(ABORT, 'semester user_id is required');
END;
CREATE TRIGGER semesters_require_user_update
BEFORE UPDATE OF user_id ON semesters
WHEN NEW.user_id IS NULL
BEGIN
	SELECT RAISE(ABORT, 'semester user_id is required');
END;
CREATE TRIGGER sessions_require_user_insert
BEFORE INSERT ON sessions
WHEN NEW.user_id IS NULL
BEGIN
	SELECT RAISE(ABORT, 'session user_id is required');
END;
CREATE TRIGGER sessions_require_user_update
BEFORE UPDATE OF user_id ON sessions
WHEN NEW.user_id IS NULL
BEGIN
	SELECT RAISE(ABORT, 'session user_id is required');
END;

DROP TABLE owner;
