import Database from 'better-sqlite3';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { applyMigrations } from '../../scripts/migration-lib.mjs';

const migrationsDirectory = resolve(fileURLToPath(new URL('../../migrations/', import.meta.url)));
let temporaryDirectory = '';

afterEach(async () => {
	if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
	temporaryDirectory = '';
});

describe('migration SQLite et persistance', () => {
	it('crée une base multi-utilisateur vide et conserve les états après fermeture', async () => {
		temporaryDirectory = await mkdtemp(join(tmpdir(), 'folio-test-'));
		const path = join(temporaryDirectory, 'app.sqlite');
		let database = new Database(path);
		database.pragma('foreign_keys = ON');
		expect(await applyMigrations(database, migrationsDirectory)).toEqual(['0001_initial.sql', '0002_multi_user.sql', '0003_pre_blocus_dates.sql', '0004_course_exams.sql', '0005_exam_grades.sql', '0006_ai_insights.sql', '0007_ai_insight_cleanup.sql', '0008_login_attempts.sql', '0009_chapter_weight.sql', '0010_day_plan.sql']);
		expect(await applyMigrations(database, migrationsDirectory)).toEqual([]);

		const now = new Date().toISOString();
		database.prepare(`INSERT INTO users (id, username, password_hash, password_salt, role, is_active, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?)`).run('user-1', 'alice', 'hashed-password', 'salt', 'admin', 1, now);
		database.prepare(`INSERT INTO semesters (id, user_id, name, start_date, pre_blocus_start_date, pre_blocus_end_date, break_date, exam_start_date, end_date, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run('sem-1', 'user-1', 'Q1', '2026-09-01', '2026-11-20', '2026-11-25', '2026-12-01', '2027-01-01', '2027-01-20', now, now);
		database.prepare('UPDATE users SET active_semester_id = ? WHERE id = ?').run('sem-1', 'user-1');
		database.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
			.run('sha256-session-hash', 'user-1', '2027-01-01T00:00:00.000Z', now);
		database.prepare(`INSERT INTO courses (id, semester_id, name, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
			.run('course-1', 'sem-1', 'Mathématiques', 0, now, now);
		database.prepare('UPDATE courses SET exam_date = ?, exam_time = ?, expected_chapter_count = ? WHERE id = ?').run('2027-01-15', '08:30', 12, 'course-1');
		expect(database.prepare('SELECT exam_date, exam_time, expected_chapter_count FROM courses WHERE id = ?').get('course-1'))
			.toEqual({ exam_date: '2027-01-15', exam_time: '08:30', expected_chapter_count: 12 });
		expect(() => database.prepare('UPDATE courses SET exam_time = ? WHERE id = ?').run('8h30', 'course-1')).toThrow();
		expect(() => database.prepare('UPDATE courses SET expected_chapter_count = ? WHERE id = ?').run(0, 'course-1')).toThrow();
		database.prepare('UPDATE courses SET exam_grade = ? WHERE id = ?').run(13.5, 'course-1');
		expect(database.prepare('SELECT exam_grade FROM courses WHERE id = ?').get('course-1')).toEqual({ exam_grade: 13.5 });
		expect(() => database.prepare('UPDATE courses SET exam_grade = ? WHERE id = ?').run(-1, 'course-1')).toThrow();
		expect(() => database.prepare('UPDATE courses SET exam_grade = ? WHERE id = ?').run(21, 'course-1')).toThrow();
		database.prepare(`INSERT INTO chapters (id, course_id, title, position, seen_status, seen_started_on,
			study_status, study_started_on, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
			.run('chapter-1', 'course-1', 'Suites', 0, 'in_progress', '2026-09-15', 'not_started', null, now, now);
		database.prepare(`UPDATE chapters SET seen_status = 'done', seen_completed_on = ?, updated_at = ? WHERE id = ?`)
			.run('2026-09-16', now, 'chapter-1');
		database.prepare(`UPDATE chapters SET study_status = 'in_progress', study_started_on = ? WHERE id = ?`)
			.run('2026-09-17', 'chapter-1');
		expect(() => database.prepare(`INSERT INTO chapters (id, course_id, title, seen_status, created_at, updated_at)
			VALUES (?, ?, ?, 'done', ?, ?)`).run('bad', 'course-1', 'Invalid', now, now)).toThrow();
		expect(() => database.prepare(`INSERT INTO semesters (id, name, start_date, break_date, exam_start_date, end_date, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run('bad-sem', 'Bad', '2026-09-01', '2026-12-01', '2027-01-01', '2027-01-20', now, now)).toThrow(/user_id is required/);
		database.close();

		database = new Database(path);
		database.pragma('foreign_keys = ON');
		expect(database.prepare('SELECT seen_status, seen_started_on, seen_completed_on, notes_status, study_status, study_started_on FROM chapters WHERE id = ?').get('chapter-1'))
			.toEqual({ seen_status: 'done', seen_started_on: '2026-09-15', seen_completed_on: '2026-09-16', notes_status: 'not_started', study_status: 'in_progress', study_started_on: '2026-09-17' });
		expect(database.prepare('SELECT active_semester_id FROM users WHERE id = ?').get('user-1')).toEqual({ active_semester_id: 'sem-1' });
		expect(database.prepare('SELECT pre_blocus_start_date, pre_blocus_end_date FROM semesters WHERE id = ?').get('sem-1'))
			.toEqual({ pre_blocus_start_date: '2026-11-20', pre_blocus_end_date: '2026-11-25' });
		expect(database.prepare('SELECT count(*) AS count FROM sessions').get()).toEqual({ count: 1 });
		expect(database.prepare('SELECT count(*) AS count FROM schema_migrations').get()).toEqual({ count: 10 });
		database.close();
	});

	it('transfère le propriétaire et ses données d’une base 0001 vers le premier compte admin', async () => {
		temporaryDirectory = await mkdtemp(join(tmpdir(), 'folio-upgrade-test-'));
		const database = new Database(join(temporaryDirectory, 'app.sqlite'));
		database.pragma('foreign_keys = ON');
		const initialMigrations = join(temporaryDirectory, 'initial-migrations');
		await mkdir(initialMigrations);
		await copyFile(join(migrationsDirectory, '0001_initial.sql'), join(initialMigrations, '0001_initial.sql'));
		const now = new Date().toISOString();
		await applyMigrations(database, initialMigrations);
		database.prepare(`INSERT INTO semesters (id, name, start_date, break_date, exam_start_date, end_date, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run('legacy-sem', 'Q1 ancien', '2025-09-01', '2025-12-01', '2026-01-01', '2026-01-20', now, now);
		database.prepare(`INSERT INTO owner (id, username, password_hash, password_salt, active_semester_id, created_at)
			VALUES (?, ?, ?, ?, ?, ?)`).run(1, 'Ancien', 'old-hash', 'old-salt', 'legacy-sem', now);
		database.prepare('INSERT INTO sessions (token_hash, expires_at, created_at) VALUES (?, ?, ?)')
			.run('old-session', '2027-01-01T00:00:00.000Z', now);
		expect(await applyMigrations(database, migrationsDirectory)).toEqual(['0002_multi_user.sql', '0003_pre_blocus_dates.sql', '0004_course_exams.sql', '0005_exam_grades.sql', '0006_ai_insights.sql', '0007_ai_insight_cleanup.sql', '0008_login_attempts.sql', '0009_chapter_weight.sql', '0010_day_plan.sql']);
		expect(database.prepare('SELECT id, username, password_hash, password_salt, role, active_semester_id FROM users').get())
			.toEqual({ id: 'legacy-owner', username: 'Ancien', password_hash: 'old-hash', password_salt: 'old-salt', role: 'admin', active_semester_id: 'legacy-sem' });
		expect(database.prepare('SELECT user_id FROM semesters WHERE id = ?').get('legacy-sem')).toEqual({ user_id: 'legacy-owner' });
		expect(database.prepare('SELECT user_id FROM sessions WHERE token_hash = ?').get('old-session')).toEqual({ user_id: 'legacy-owner' });
		expect(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'owner'").get()).toBeUndefined();
		database.close();
	});
});
