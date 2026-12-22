DROP TABLE login_attempts;

CREATE TABLE login_attempts (
	username TEXT NOT NULL COLLATE NOCASE,
	address TEXT NOT NULL,
	failures INTEGER NOT NULL DEFAULT 0 CHECK (failures >= 0),
	updated_at TEXT NOT NULL,
	PRIMARY KEY (username, address)
);
