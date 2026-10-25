ALTER TABLE semesters ADD COLUMN pre_blocus_end_date TEXT;
ALTER TABLE semesters ADD COLUMN pre_blocus_start_date TEXT
	CHECK (
		(pre_blocus_start_date IS NULL AND pre_blocus_end_date IS NULL)
		OR (
			pre_blocus_start_date IS NOT NULL
			AND pre_blocus_end_date IS NOT NULL
			AND start_date <= pre_blocus_start_date
			AND pre_blocus_start_date <= pre_blocus_end_date
			AND pre_blocus_end_date < break_date
		)
	);
