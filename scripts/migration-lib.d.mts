import type Database from 'better-sqlite3';

export function applyMigrations(database: Database.Database, migrationsDirectory: string): Promise<string[]>;
export function backupBeforeMigrations(database: Database.Database, migrationsDirectory: string, backupDirectory: string): Promise<string | null>;
