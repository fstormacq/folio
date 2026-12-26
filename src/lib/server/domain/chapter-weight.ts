/** Weight of the chapters: pages × effort. Pure. */

export type Weighable = { pages: number | null; effort: number };

const mean = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);

export function averagePages(chapters: Weighable[]): number | null {
	return mean(chapters.flatMap((chapter) => (chapter.pages === null ? [] : [chapter.pages])));
}

/**
 * Unknown pages take the average of the course, else `fallbackPages` (the average of the semester),
 * else 1: without any page count, every chapter weighs the same.
 * `unlisted` is the weight of a chapter that is expected but not added yet.
 */
export function chapterWeights(chapters: Weighable[], fallbackPages: number | null): { weights: number[]; unlisted: number } {
	const pages = averagePages(chapters) ?? fallbackPages ?? 1;
	const weights = chapters.map((chapter) => (chapter.pages ?? pages) * chapter.effort);
	return { weights, unlisted: mean(weights) ?? pages };
}
