import { describe, expect, it } from 'vitest';
import { accountInput, semesterInput, userInput } from '../../src/lib/server/validation';

const semester = {
	name: 'Q1',
	academicYear: '',
	startDate: '2026-09-01',
	breakDate: '2026-12-01',
	examStartDate: '2027-01-01',
	endDate: '2027-01-20'
};

describe('validation du quadrimestre', () => {
	it('accepte la date civile d’examen en fin de quadrimestre', () => {
		expect(semesterInput.safeParse({ ...semester, examStartDate: semester.endDate }).success).toBe(true);
	});

	it('accepte les deux dates de pré-blocus facultatives dans le quadrimestre', () => {
		expect(semesterInput.safeParse({ ...semester, preBlocusStartDate: '2026-11-20', preBlocusEndDate: '2026-11-25' }).success).toBe(true);
		expect(semesterInput.safeParse({ ...semester, preBlocusStartDate: '', preBlocusEndDate: '' }).success).toBe(true);
		expect(semesterInput.safeParse({ ...semester, preBlocusStartDate: '2026-11-20', preBlocusEndDate: '' }).success).toBe(false);
		expect(semesterInput.safeParse({ ...semester, preBlocusStartDate: '2026-12-01', preBlocusEndDate: '2026-12-02' }).success).toBe(false);
	});

	it('refuse un ordre de dates impossible et les dates civiles invalides', () => {
		expect(semesterInput.safeParse({ ...semester, breakDate: semester.startDate }).success).toBe(false);
		expect(semesterInput.safeParse({ ...semester, examStartDate: '2026-02-30' }).success).toBe(false);
	});
});

describe('validation des comptes', () => {
	it('exige un nom et un mot de passe, avec un rôle explicite pour les comptes créés par admin', () => {
		expect(accountInput.safeParse({ username: 'alice', password: 'mot de passe assez long' }).success).toBe(true);
		expect(accountInput.safeParse({ username: 'alice', password: '12345678' }).success).toBe(true);
		expect(accountInput.safeParse({ username: 'alice', password: '1234567' }).success).toBe(false);
		expect(accountInput.safeParse({ username: 'ab', password: 'mot de passe assez long' }).success).toBe(false);
		expect(userInput.safeParse({ username: 'bob', password: 'mot de passe assez long', role: 'user' }).success).toBe(true);
		expect(userInput.safeParse({ username: 'bob', password: 'mot de passe assez long', role: 'root' }).success).toBe(false);
	});
});
