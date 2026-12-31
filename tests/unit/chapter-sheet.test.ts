import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import ChapterSheet from '../../src/lib/components/ChapterSheet.svelte';
import Sheet from '../../src/lib/components/Sheet.svelte';
import type { Chapter } from '../../src/lib/types';

const chapter: Chapter = {
	id: 'c1', title: 'Dérivées', description: null, position: 1, pages: 20, effort: 1,
	seenStatus: 'in_progress', seenStartedOn: '2026-10-20', seenCompletedOn: null,
	notesStatus: 'not_started', notesStartedOn: null, notesCompletedOn: null,
	studyStatus: 'not_started', studyStartedOn: null, studyCompletedOn: null
};

const sheet = (open: boolean) => render(ChapterSheet, { props: { chapter, open, today: '2026-10-25' } }).body;
const snippet = (html: string) => createRawSnippet(() => ({ render: () => html }));
// Svelte adds scoping classes, so class names are compared one by one.
const classNames = (body: string) => [...body.matchAll(/class="([^"]*)"/g)].flatMap((match) => match[1].split(/\s+/));

describe('fiche chapitre', () => {
	it('s’ouvre sur la progression, avec « Modifier » dans l’en-tête avant « Fermer »', () => {
		const body = sheet(true);
		expect(body).toMatch(/<dialog[^>]*aria-label="Dérivées"/);
		expect(body).toContain('action="?/updateChapterProgress"');
		expect(body).toContain('Enregistrer la progression');
		expect(body.match(/<header[\s\S]*?<\/header>/)?.[0]).toMatch(/Modifier[\s\S]*aria-label="Fermer"/);
	});

	it('n’affiche ni section repliable, ni formulaire de modification, ni suppression', () => {
		const body = sheet(true);
		expect(body).not.toContain('<details');
		// The closing quote matters: "?/updateChapter" is a prefix of "?/updateChapterProgress".
		expect(body).not.toContain('action="?/updateChapter"');
		expect(body).not.toContain('Retour');
		expect(body).not.toContain('Supprimer le chapitre');
	});

	it('ne rend aucun formulaire quand elle est fermée', () => {
		expect(sheet(false)).not.toContain('<form');
	});
});

describe('action d’en-tête d’une feuille', () => {
	const props = { open: true, title: 'Titre', children: snippet('<p>Contenu</p>') };

	it('n’ajoute rien sans action', () => {
		const { body } = render(Sheet, { props });
		const names = classNames(body);
		expect(names).toContain('sheet-header');
		expect(names).not.toContain('header-action');
		expect(names).not.toContain('with-action');
		expect(body).not.toContain('autofocus');
	});

	it('rend l’action avant le bouton de fermeture', () => {
		const headerAction = snippet('<button type="button">Action</button>');
		const { body } = render(Sheet, { props: { ...props, headerAction } });
		expect(classNames(body)).toEqual(expect.arrayContaining(['header-action', 'with-action']));
		expect(body).toMatch(/header-action[\s\S]*>Action<\/button>[\s\S]*aria-label="Fermer"/);
	});

	it('donne le premier focus à la feuille, pas au bouton de l’en-tête', () => {
		const headerAction = snippet('<button type="button">Action</button>');
		const { body } = render(Sheet, { props: { ...props, headerAction } });
		expect(body.match(/<[^>]*autofocus[^>]*>/g)).toEqual([expect.stringMatching(/sheet-body[^>]*tabindex="-1"/)]);
	});
});
