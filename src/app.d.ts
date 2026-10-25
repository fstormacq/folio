import type { users } from '$lib/server/db/schema';

declare global {
	namespace App {
		interface Locals {
			user: typeof users.$inferSelect | null;
		}
	}
}

export {};
