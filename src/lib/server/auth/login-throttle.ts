import { and, eq, lt } from 'drizzle-orm';
import { isIPv6 } from 'node:net';
import { db } from '$lib/server/db';
import { loginAttempts } from '$lib/server/db/schema';

export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60 * 1000;

/** The eight 16-bit groups of a valid IPv6 address. */
function ipv6Groups(address: string): number[] {
	const parse = (part: string) =>
		part === ''
			? []
			: part.split(':').flatMap((group) => {
					if (!group.includes('.')) return [parseInt(group, 16)];
					const [a, b, c, d] = group.split('.').map(Number);
					return [(a << 8) | b, (c << 8) | d];
				});
	const [head, tail] = address.split('::');
	const start = parse(head);
	if (tail === undefined) return start;
	const end = parse(tail);
	return [...start, ...Array<number>(8 - start.length - end.length).fill(0), ...end];
}

function normaliseAddress(address: string): string {
	const bare = address.split('%')[0];
	if (!isIPv6(bare)) return bare;
	const groups = ipv6Groups(bare);
	if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
		return [groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff].join('.');
	}
	// One subscriber usually holds a whole /64, so rotating inside it must not reset the count.
	return `${groups.slice(0, 4).map((group) => group.toString(16)).join(':')}::/64`;
}

const attemptRow = (username: string, address: string) =>
	and(eq(loginAttempts.username, username), eq(loginAttempts.address, address));

/**
 * Counts an attempt before the password is checked, so that parallel requests cannot
 * all pass the limit. Returns false once the limit is reached.
 */
export function reserveAttempt(username: string, address: string): boolean {
	const client = normaliseAddress(address);
	return db.transaction(
		(tx) => {
			const now = Date.now();
			tx.delete(loginAttempts).where(lt(loginAttempts.updatedAt, new Date(now - WINDOW_MS).toISOString())).run();
			const failures = tx.select().from(loginAttempts).where(attemptRow(username, client)).get()?.failures ?? 0;
			// Leaving updatedAt untouched lets the block expire even if the client keeps trying.
			if (failures >= MAX_FAILURES) return false;
			const next = { failures: failures + 1, updatedAt: new Date(now).toISOString() };
			tx.insert(loginAttempts)
				.values({ username, address: client, ...next })
				.onConflictDoUpdate({ target: [loginAttempts.username, loginAttempts.address], set: next })
				.run();
			return true;
		},
		{ behavior: 'immediate' }
	);
}

export function clearAttempts(username: string, address: string): void {
	db.delete(loginAttempts).where(attemptRow(username, normaliseAddress(address))).run();
}
