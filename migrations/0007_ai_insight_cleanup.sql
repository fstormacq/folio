-- ai_insights.subject_id points to a course or a semester, so it cannot be a foreign key:
-- triggers remove a text with its subject, cascades included.
DELETE FROM ai_insights
WHERE (kind = 'course' AND subject_id NOT IN (SELECT id FROM courses))
	OR (kind = 'session' AND subject_id NOT IN (SELECT id FROM semesters));

CREATE TRIGGER courses_delete_ai_insight
AFTER DELETE ON courses
BEGIN
	DELETE FROM ai_insights WHERE kind = 'course' AND subject_id = OLD.id;
END;
CREATE TRIGGER semesters_delete_ai_insight
AFTER DELETE ON semesters
BEGIN
	DELETE FROM ai_insights WHERE kind = 'session' AND subject_id = OLD.id;
END;
