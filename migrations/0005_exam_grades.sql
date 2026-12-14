ALTER TABLE courses ADD COLUMN exam_grade REAL
	CHECK (exam_grade IS NULL OR (exam_grade >= 0 AND exam_grade <= 20));
