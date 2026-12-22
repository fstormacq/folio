import { describe, expect, it } from 'vitest';
import { PASS_GRADE, examSession, type ExamCourse } from '../../src/lib/server/domain/exam-session';

const TODAY = '2027-01-08';

function course(id: string, overrides: Partial<ExamCourse> = {}): ExamCourse {
	return { id, name: id, credits: 5, examDate: null, examTime: null, examGrade: null, studyPercent: null, chaptersRemaining: 0, ...overrides };
}

const stateOf = (c: ExamCourse) => examSession([c], TODAY).exams.concat(examSession([c], TODAY).unscheduled)[0].state;

describe('session d’examens : états', () => {
	it('expose la note de réussite à 10', () => {
		expect(PASS_GRADE).toBe(10);
	});

	it('détecte un cours sans date ni note comme non planifié', () => {
		expect(stateOf(course('a'))).toBe('unscheduled');
	});

	it('détecte un examen à venir, aujourd’hui et en attente de résultat', () => {
		expect(stateOf(course('a', { examDate: '2027-01-09' }))).toBe('upcoming');
		expect(stateOf(course('a', { examDate: TODAY }))).toBe('today');
		expect(stateOf(course('a', { examDate: '2027-01-07' }))).toBe('awaiting_result');
	});

	it('considère réussi à partir de 10 inclus et raté en dessous', () => {
		expect(stateOf(course('a', { examDate: '2027-01-07', examGrade: 10 }))).toBe('passed');
		expect(stateOf(course('a', { examDate: '2027-01-07', examGrade: 9.9 }))).toBe('failed');
	});

	it('remet à venir un examen raté replanifié en seconde session', () => {
		const session = examSession([course('a', { examDate: '2027-01-20', examGrade: 7 })], TODAY);
		expect(session.upcoming.map((exam) => exam.id)).toEqual(['a']);
		expect(session.past).toHaveLength(0);
		expect(session.credits).toMatchObject({ failed: 0, pending: 5 });
	});

	it('garde réussi un examen noté dont la date est future, et raté un examen noté le jour même', () => {
		expect(stateOf(course('a', { examDate: '2027-01-20', examGrade: 12 }))).toBe('passed');
		expect(stateOf(course('a', { examDate: TODAY, examGrade: 7 }))).toBe('failed');
	});

	it('traite un cours noté sans date comme réussi ou raté', () => {
		const session = examSession([course('ok', { examGrade: 14 }), course('ko', { examGrade: 4 })], TODAY);
		expect(session.exams).toHaveLength(0);
		expect(session.unscheduled).toHaveLength(0);
		expect(session.past.map((e) => [e.id, e.state])).toEqual([['ok', 'passed'], ['ko', 'failed']]);
	});
});

describe('session d’examens : tri et partitions', () => {
	it('trie par date puis par heure', () => {
		const session = examSession([
			course('c', { examDate: '2027-01-15', examTime: '14:00' }),
			course('b', { examDate: '2027-01-15', examTime: '08:30' }),
			course('a', { examDate: '2027-01-12' })
		], TODAY);
		expect(session.exams.map((e) => e.id)).toEqual(['a', 'b', 'c']);
	});

	it('sépare à venir, passés et non planifiés', () => {
		const session = examSession([
			course('past', { examDate: '2027-01-05' }),
			course('today', { examDate: TODAY }),
			course('future', { examDate: '2027-01-20' }),
			course('none')
		], TODAY);
		expect(session.upcoming.map((e) => e.id)).toEqual(['today', 'future']);
		expect(session.past.map((e) => e.id)).toEqual(['past']);
		expect(session.unscheduled.map((e) => e.id)).toEqual(['none']);
		expect(session.next?.id).toBe('today');
	});

	it('n’a pas de prochain examen quand rien n’est à venir', () => {
		expect(examSession([course('past', { examDate: '2027-01-05' })], TODAY).next).toBeNull();
	});
});

describe('session d’examens : jours de révision', () => {
	it('compte depuis aujourd’hui pour le premier examen à venir, jour d’examen exclu', () => {
		const session = examSession([course('a', { examDate: '2027-01-12' })], TODAY);
		expect(session.exams[0].revisionDays).toBe(4);
		expect(session.exams[0].daysLeft).toBe(4);
	});

	it('compte les jours strictement entre deux examens', () => {
		const session = examSession([course('a', { examDate: '2027-01-12' }), course('b', { examDate: '2027-01-15' })], TODAY);
		expect(session.exams.map((e) => e.revisionDays)).toEqual([4, 2]);
	});

	it('compte entre aujourd’hui et le suivant quand l’examen précédent est aujourd’hui', () => {
		const session = examSession([course('a', { examDate: TODAY }), course('b', { examDate: '2027-01-11' })], TODAY);
		expect(session.exams.map((e) => e.revisionDays)).toEqual([null, 2]);
	});

	it('donne null aux examens passés et repart d’aujourd’hui après eux', () => {
		const session = examSession([course('old', { examDate: '2027-01-04' }), course('a', { examDate: '2027-01-10' })], TODAY);
		expect(session.exams.map((e) => e.revisionDays)).toEqual([null, 2]);
	});

	it('renvoie 0 jour pour deux examens consécutifs', () => {
		const session = examSession([course('a', { examDate: '2027-01-12' }), course('b', { examDate: '2027-01-13' })], TODAY);
		expect(session.exams[1].revisionDays).toBe(0);
	});
});

describe('session d’examens : crédits et moyenne', () => {
	it('totalise crédits acquis, ratés et en attente, null compté comme 0', () => {
		const session = examSession([
			course('p', { credits: 6, examDate: '2027-01-05', examGrade: 12 }),
			course('f', { credits: 4, examDate: '2027-01-05', examGrade: 8 }),
			course('w', { credits: 5, examDate: '2027-01-20' }),
			course('n', { credits: null })
		], TODAY);
		expect(session.credits).toEqual({ total: 15, acquired: 6, failed: 4, pending: 5 });
	});

	it('calcule la moyenne pondérée par les crédits', () => {
		const session = examSession([
			course('a', { credits: 6, examGrade: 12, examDate: '2027-01-05' }),
			course('b', { credits: 2, examGrade: 8, examDate: '2027-01-05' })
		], TODAY);
		expect(session.average).toBeCloseTo(11);
		expect(session.gradedCount).toBe(2);
	});

	it('retombe sur la moyenne simple sans crédits', () => {
		const session = examSession([
			course('a', { credits: null, examGrade: 12 }),
			course('b', { credits: 0, examGrade: 8 })
		], TODAY);
		expect(session.average).toBe(10);
	});

	it('ignore les cours non notés et renvoie null sans note', () => {
		expect(examSession([course('a', { examDate: '2027-01-20' })], TODAY).average).toBeNull();
		const mixed = examSession([course('a', { credits: 5, examGrade: 14 }), course('b', { credits: 5 })], TODAY);
		expect(mixed.average).toBe(14);
	});
});

describe('session d’examens : message d’encouragement', () => {
	it('gère l’absence de cours', () => {
		const { message } = examSession([], TODAY);
		expect(message.tone).toBe('steady');
		expect(message.title).toBe('Aucun cours pour l’instant');
	});

	it('annonce le jour J', () => {
		const { message } = examSession([course('Maths', { name: 'Maths', examDate: TODAY, studyPercent: 80 })], TODAY);
		expect(message.tone).toBe('focus');
		expect(message.title).toContain('Maths');
		expect(message.body).toContain('80 %');
	});

	it('célèbre quand tout est terminé et réussi', () => {
		const { message } = examSession([course('a', { examDate: '2027-01-05', examGrade: 12 })], TODAY);
		expect(message.tone).toBe('celebrate');
		expect(message.body).toContain('5 crédits');
	});

	it('soutient quand tout est terminé avec un échec', () => {
		const { message } = examSession([
			course('a', { examDate: '2027-01-05', examGrade: 12 }),
			course('b', { examDate: '2027-01-06', examGrade: 5 })
		], TODAY);
		expect(message.tone).toBe('support');
		expect(message.body).toContain('1 examen à repasser');
	});

	it('décrit une session en cours avec les comptes', () => {
		const { message } = examSession([
			course('a', { examDate: '2027-01-05', examGrade: 12 }),
			course('b', { name: 'Bio', examDate: '2027-01-12' }),
			course('c', { examDate: '2027-01-14' })
		], TODAY);
		expect(message.tone).toBe('steady');
		expect(message.title).toBe('1 examen derrière toi, plus que 2');
		expect(message.body).toContain('Bio dans 4 jours');
	});

	it('passe en soutien en cours de session avec un échec', () => {
		const { message } = examSession([
			course('a', { examDate: '2027-01-05', examGrade: 3 }),
			course('b', { examDate: '2027-01-12' })
		], TODAY);
		expect(message.tone).toBe('support');
	});

	it('encourage selon l’avancement avant la session', () => {
		const tone = (studyPercent: number | null) => examSession([course('a', { examDate: '2027-01-12', studyPercent })], TODAY).message.tone;
		expect(tone(70)).toBe('steady');
		expect(tone(100)).toBe('steady');
		expect(tone(69)).toBe('focus');
		expect(tone(1)).toBe('focus');
		expect(tone(0)).toBe('focus');
		expect(tone(null)).toBe('focus');
	});

	it('attend les résultats quand il ne reste que des examens passés sans note', () => {
		const { message } = examSession([course('a', { examDate: '2027-01-05' })], TODAY);
		expect(message.title).toBe('En attente des résultats');
	});

	it('demande de fixer les dates quand tout est non planifié', () => {
		const { message } = examSession([course('a')], TODAY);
		expect(message.title).toBe('Fixe tes dates d’examen');
	});
});
