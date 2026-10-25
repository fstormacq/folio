import { redirect, type Handle } from '@sveltejs/kit';
import { userForSession, SESSION_COOKIE } from '$lib/server/auth/session';
import { hasAnyUsers } from '$lib/server/services/accounts';

const publicPaths = new Set(['/setup', '/login', '/healthz']);

export const handle: Handle = async ({ event, resolve }) => {
	const path = event.url.pathname;
	if (path.startsWith('/_app/') || path === '/favicon.ico' || path === '/robots.txt') return resolve(event);
	const publicRoute = publicPaths.has(path);
	const token = event.cookies.get(SESSION_COOKIE);
	event.locals.user = token ? await userForSession(token) : null;
	if (token && !event.locals.user) event.cookies.delete(SESSION_COOKIE, { path: '/' });

	if (!event.locals.user) {
		const accountsExist = hasAnyUsers();
		if (!accountsExist && path !== '/setup' && path !== '/healthz') throw redirect(303, '/setup');
		if (accountsExist && path !== '/login' && path !== '/healthz' && !publicRoute) {
			throw redirect(303, '/login');
		}
		if (accountsExist && path === '/setup') throw redirect(303, '/login');
	} else if (path === '/login' || path === '/setup') {
		throw redirect(303, '/');
	}
	return resolve(event);
};
