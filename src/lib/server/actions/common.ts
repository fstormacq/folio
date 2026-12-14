import { redirect, type RequestEvent } from '@sveltejs/kit';

export const timestamp = () => new Date().toISOString();

export function requireUser(event: Pick<RequestEvent, 'locals'>) {
	if (!event.locals.user) throw redirect(303, '/login');
	return event.locals.user;
}
