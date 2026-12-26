-- New kind of text: the plan of the day, one per semester. A CHECK cannot be altered, so the table is rebuilt.
DROP TRIGGER courses_delete_ai_insight;
DROP TRIGGER semesters_delete_ai_insight;

CREATE TABLE ai_insights_new (
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	kind TEXT NOT NULL CHECK (kind IN ('session', 'course', 'day')),
	subject_id TEXT NOT NULL,
	input_hash TEXT NOT NULL,
	model TEXT NOT NULL,
	content_json TEXT NOT NULL,
	created_at TEXT NOT NULL,
	PRIMARY KEY (user_id, kind, subject_id)
);
INSERT INTO ai_insights_new (user_id, kind, subject_id, input_hash, model, content_json, created_at)
SELECT user_id, kind, subject_id, input_hash, model, content_json, created_at FROM ai_insights;
DROP TABLE ai_insights;
ALTER TABLE ai_insights_new RENAME TO ai_insights;

CREATE TRIGGER courses_delete_ai_insight
AFTER DELETE ON courses
BEGIN
	DELETE FROM ai_insights WHERE kind = 'course' AND subject_id = OLD.id;
END;
CREATE TRIGGER semesters_delete_ai_insight
AFTER DELETE ON semesters
BEGIN
	DELETE FROM ai_insights WHERE kind IN ('session', 'day') AND subject_id = OLD.id;
END;
