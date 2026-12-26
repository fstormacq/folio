// Chapter weight inputs, shared by the server and the forms.

export const effortChoices = [
	{ value: 0.5, label: '0,5 · facile' },
	{ value: 0.75, label: '0,75 · léger' },
	{ value: 1, label: '1 · normal' },
	{ value: 1.5, label: '1,5 · dense' },
	{ value: 2, label: '2 · très dense' }
] as const;
export const MAX_PAGES = 5000;

export type ChapterLine = { title: string; pages: number | null; effort: number };

/**
 * "Titre | 200" or "Titre | 200 | 1,5". Anything else is a plain title, pipes included:
 * a line is never cut on a guess.
 */
export function parseChapterLine(line: string): ChapterLine {
	const plain = { title: line, pages: null, effort: 1 };
	const match = /^(.*\S)\s*\|\s*(\d{1,4})\s*(?:p\.?|pages?)?\s*(?:\|\s*(\d(?:[.,]\d{1,2})?)\s*)?$/i.exec(line);
	// "Titre | 200 | 3": 3 is an invalid effort, not a page count.
	if (!match || (!match[3] && /\|\s*\d+\s*$/.test(match[1]))) return plain;
	const pages = Number(match[2]);
	const effort = match[3] ? Number(match[3].replace(',', '.')) : 1;
	if (pages < 1 || pages > MAX_PAGES || !effortChoices.some((choice) => choice.value === effort)) return plain;
	return { title: match[1], pages, effort };
}
