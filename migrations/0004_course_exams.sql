ALTER TABLE courses ADD COLUMN exam_date TEXT
	CHECK (exam_date IS NULL OR exam_date GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]');
ALTER TABLE courses ADD COLUMN exam_time TEXT
	CHECK (exam_time IS NULL OR exam_time GLOB '[0-2][0-9]:[0-5][0-9]');
ALTER TABLE courses ADD COLUMN expected_chapter_count INTEGER
	CHECK (expected_chapter_count IS NULL OR (expected_chapter_count >= 1 AND expected_chapter_count <= 500));
CREATE INDEX IF NOT EXISTS chapters_study_completed_idx ON chapters (course_id, study_completed_on);
