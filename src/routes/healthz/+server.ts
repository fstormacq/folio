import { json } from '@sveltejs/kit';
import { sqlite } from '$lib/server/db';

export function GET() {
	try {
		sqlite.prepare('SELECT 1').get();
		return json({ status: 'ok' });
	} catch {
		return json({ status: 'unavailable' }, { status: 503 });
	}
}
