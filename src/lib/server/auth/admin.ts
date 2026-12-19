import { error, redirect } from '@sveltejs/kit';

/** Guards admin pages and actions: login required, then the admin role. */
export function requireAdmin(user: App.Locals['user']) {
	if (!user) throw redirect(303, '/login');
	if (user.role !== 'admin') throw error(403, 'Cette page est réservée aux administrateurs.');
	return user;
}
