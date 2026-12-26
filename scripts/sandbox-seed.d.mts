import type Database from 'better-sqlite3';

export const SANDBOX_USERNAME: string;
export function civilToday(timeZone?: string, now?: Date): string;
export function seedSandbox(database: Database.Database, today: string): void;
