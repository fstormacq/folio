<script module lang="ts">
	import { formatNumber } from '$lib/format';

	/** « 120 p. · effort 1,5 » ; empty when there is nothing to say. */
	export function weightCaption({ pages, effort }: { pages: number | null; effort: number }) {
		return [pages === null ? '' : `${formatNumber(pages)} p.`, effort === 1 ? '' : `effort ${formatNumber(effort)}`].filter(Boolean).join(' · ');
	}
</script>

<script lang="ts">
	import { enhance } from '$app/forms';
	import { submit } from '$lib/client/forms';
	import { effortChoices, MAX_PAGES } from '$lib/chapter-weight';
	import type { Chapter } from '$lib/types';

	let { chapters, onDone }: { chapters: Chapter[]; onDone: () => void } = $props();
</script>

<form method="POST" action="?/updateChapterWeights" use:enhance={submit({ reset: false, onSuccess: onDone })}>
	<div class="line head" aria-hidden="true">
		<span class="name">Chapitre</span>
		<span>Pages</span>
		<span>Effort</span>
	</div>
	<ul>
		{#each chapters as chapter (chapter.id)}
			<li class="line">
				<span class="name" title={chapter.title}>{chapter.title}</span>
				<input type="hidden" name="chapterIds" value={chapter.id} />
				<input type="number" name="pages" min="1" max={MAX_PAGES} step="1" inputmode="numeric" value={chapter.pages ?? ''} aria-label={`Pages de ${chapter.title}`} />
				<select name="efforts" aria-label={`Effort pour ${chapter.title}`}>
					{#each effortChoices as choice (choice.value)}
						<option value={choice.value} selected={choice.value === chapter.effort}>{choice.label}</option>
					{/each}
				</select>
			</li>
		{/each}
	</ul>
	<p class="caption note">Poids = pages × effort. Sans nombre de pages, Folio prend la moyenne du cours.</p>
	<div class="form-actions sticky"><button class="btn" type="submit">Enregistrer</button></div>
</form>

<style>
	ul { margin: 0; padding: 0; list-style: none; }
	.line { display: grid; grid-template-columns: minmax(0, 1fr) 92px 156px; align-items: center; gap: 6px 8px; }
	li { padding: 8px 0; border-top: 1px solid var(--separator); }
	.head { padding-bottom: 6px; color: var(--text-secondary); font-size: var(--text-footnote); font-weight: 600; }
	.name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.note { margin-top: 10px; }
	/* Phones: the title takes its own line, the two inputs share the next one. */
	@media (max-width: 480px) {
		.line { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
		li .name { grid-column: 1 / -1; }
		.head .name { display: none; }
	}
</style>
