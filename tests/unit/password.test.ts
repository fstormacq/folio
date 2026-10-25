import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/lib/server/auth/password';

describe('authentification locale', () => {
	it('vérifie un mot de passe scrypt et rejette une valeur incorrecte', async () => {
		const stored = await hashPassword('une phrase de passe suffisamment longue');
		expect(stored.salt).not.toBe('');
		expect(await verifyPassword('une phrase de passe suffisamment longue', stored.salt, stored.hash)).toBe(true);
		expect(await verifyPassword('mauvaise phrase', stored.salt, stored.hash)).toBe(false);
	});
});
