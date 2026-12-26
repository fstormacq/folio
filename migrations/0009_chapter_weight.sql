-- Weight of a chapter = pages × effort. Unknown pages are estimated from the other chapters.
ALTER TABLE chapters ADD COLUMN pages INTEGER CHECK (pages IS NULL OR (pages >= 1 AND pages <= 5000));
ALTER TABLE chapters ADD COLUMN effort REAL NOT NULL DEFAULT 1 CHECK (effort > 0 AND effort <= 4);
