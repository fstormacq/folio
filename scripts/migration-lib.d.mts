import type Database from 'better-sqlite3';

export function applyMigrations(database: Database.Database, migrationsDirectory: string): Promise<string[]>;
