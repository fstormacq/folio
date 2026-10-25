import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { sessions, users } from '$lib/server/db/schema';

export const SESSION_COOKIE = 'folio_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14;

export function sessionCookieOptions() {
	const secure = process.env.ORIGIN
		? process.env.ORIGIN.toLowerCase().startsWith('https://')
		: process.env.NODE_ENV === 'production';
	return {
		path: '/',
		httpOnly: true,
		sameSite: 'lax' as const,
		secure,
		maxAge: SESSION_TTL_SECONDS
	};
}

export function hashSessionToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: string, replaceExisting = false): string {
	const token = randomBytes(32).toString('base64url');
	const now = new Date();
	db.transaction(() => {
		if (replaceExisting) db.delete(sessions).where(eq(sessions.userId, userId)).run();
		db.insert(sessions).values({
			tokenHash: hashSessionToken(token),
			userId,
			createdAt: now.toISOString(),
			expiresAt: new Date(now.valueOf() + SESSION_TTL_SECONDS * 1000).toISOString()
		}).run();
	});
	return token;
}

export async function userForSession(token: string) {
	const tokenHash = hashSessionToken(token);
	const now = new Date().toISOString();
	const active = await db.select({ userId: sessions.userId }).from(sessions)
		.where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now))).get();
	if (!active) {
		await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash)).run();
		return null;
	}
	return (await db.select().from(users).where(and(eq(users.id, active.userId), eq(users.isActive, true))).get()) ?? null;
}
