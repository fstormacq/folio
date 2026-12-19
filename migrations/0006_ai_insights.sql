CREATE TABLE IF NOT EXISTS app_settings (
	key TEXT PRIMARY KEY NOT NULL,
	value_json TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_insights (
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	kind TEXT NOT NULL CHECK (kind IN ('session', 'course')),
	subject_id TEXT NOT NULL,
	input_hash TEXT NOT NULL,
	model TEXT NOT NULL,
	content_json TEXT NOT NULL,
	created_at TEXT NOT NULL,
	PRIMARY KEY (user_id, kind, subject_id)
);
