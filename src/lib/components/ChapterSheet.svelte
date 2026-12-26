<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import DateInput from './DateInput.svelte';
	import Sheet from './Sheet.svelte';
	import ConfirmButton from './ConfirmButton.svelte';
	import { submit } from '$lib/client/forms';
	import { axisLongLabels } from '$lib/format';
	import { effortChoices, MAX_PAGES } from '$lib/chapter-weight';
	import type { Axis, Chapter, ProgressState } from '$lib/types';

	let { chapter, open = $bindable(false), today }: { chapter: Chapter; open?: boolean; today: string } = $props();

	const axes: Axis[] = ['seen', 'notes', 'study'];
	const options: { value: ProgressState; label: string }[] = [
		{ value: 'not_started', label: 'À faire' },
		{ value: 'in_progress', label: 'En cours' },
		{ value: 'done', label: 'Terminé' }
	];

	// Captured when the sheet opens (the parent re-creates this component per chapter).
	const initial = untrack(() => chapter);
	let draft = $state(Object.fromEntries(axes.map((axis) => [axis, {
		status: initial[`${axis}Status`],
		startedOn: initial[`${axis}StartedOn`] ?? '',
		completedOn: initial[`${axis}CompletedOn`] ?? ''
	}])) as Record<Axis, { status: ProgressState; startedOn: string; completedOn: string }>);

	const allDone = $derived(axes.every((axis) => chapter[`${axis}Status`] === 'done'));

	function choose(axis: Axis, status: ProgressState) {
		const item = draft[axis];
		if (status === 'not_started') { item.startedOn = ''; item.completedOn = ''; }
		if (status === 'in_progress') { item.startedOn ||= today; item.completedOn = ''; }
		if (status === 'done') item.completedOn ||= today;
		item.status = status;
	}
</script>

<Sheet bind:open title={chapter.title} subtitle={chapter.description ?? undefined}>
	{#if !allDone}
		<form method="POST" action="?/completeChapter" use:enhance={submit({ onSuccess: () => (open = false) })}>
			<input type="hidden" name="chapterId" value={chapter.id} />
			<button class="btn block complete" type="submit">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" /></svg>
				Marquer tout comme terminé
			</button>
		</form>
	{/if}

	<form method="POST" action="?/updateChapterProgress" use:enhance={submit({ onSuccess: () => (open = false) })} class="progress-form">
		<input type="hidden" name="chapterId" value={chapter.id} />
		{#each axes as axis (axis)}
			{@const item = draft[axis]}
			<fieldset class={`axis ${axis}`}>
				<legend><i class="dot" aria-hidden="true"></i>{axisLongLabels[axis]}</legend>
				<div class="segmented" role="radiogroup" aria-label={axisLongLabels[axis]}>
					{#each options as option (option.value)}
						<label class:active={item.status === option.value}>
							<input type="radio" name={`${axis}Status`} value={option.value} checked={item.status === option.value} onchange={() => choose(axis, option.value)} />
							{option.label}
						</label>
					{/each}
				</div>
				{#if item.status === 'not_started'}
					<input type="hidden" name={`${axis}StartedOn`} value="" />
					<input type="hidden" name={`${axis}CompletedOn`} value="" />
				{:else}
					<div class="dates">
						<label class="field">Début<DateInput name={`${axis}StartedOn`} bind:value={item.startedOn} max={item.completedOn || today} /></label>
						{#if item.status === 'done'}
							<label class="field">Fin<DateInput name={`${axis}CompletedOn`} bind:value={item.completedOn} min={item.startedOn} max={today} required /></label>
						{:else}
							<input type="hidden" name={`${axis}CompletedOn`} value="" />
						{/if}
					</div>
				{/if}
			</fieldset>
		{/each}
		<div class="form-actions"><button class="btn" type="submit">Enregistrer la progression</button></div>
	</form>

	<details class="more">
		<summary>Modifier ou supprimer</summary>
		<form method="POST" action="?/updateChapter" use:enhance={submit({ onSuccess: () => (open = false) })} class="stack rename">
			<input type="hidden" name="chapterId" value={chapter.id} />
			<label class="field">Titre<input name="title" value={chapter.title} maxlength="200" required /></label>
			<label class="field"><span>Description <span class="optional">facultatif</span></span><input name="description" value={chapter.description ?? ''} maxlength="1000" /></label>
			<div class="weight">
				<label class="field"><span>Pages <span class="optional">facultatif</span></span><input type="number" name="pages" min="1" max={MAX_PAGES} step="1" inputmode="numeric" value={chapter.pages ?? ''} /></label>
				<label class="field">Effort<select name="effort">
					{#each effortChoices as choice (choice.value)}
						<option value={choice.value} selected={choice.value === chapter.effort}>{choice.label}</option>
					{/each}
				</select></label>
			</div>
			<div class="more-actions"><button class="btn secondary" type="submit">Enregistrer</button></div>
		</form>
		<div class="delete">
			<ConfirmButton action="?/deleteChapter" fields={{ chapterId: chapter.id }} title="Supprimer ce chapitre ?" message={`« ${chapter.title} » et sa progression seront définitivement supprimés.`} confirmLabel="Supprimer" label="Supprimer le chapitre" />
		</div>
	</details>
</Sheet>

<style>
	.complete { margin-bottom: 18px; }
	.complete svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
	.progress-form { display: grid; gap: 14px; }
	.axis { --c: var(--ring-seen); margin: 0; padding: 14px; border: 0; border-radius: var(--radius-m); background: var(--surface-secondary); }
	.axis.notes { --c: var(--ring-notes); }
	.axis.study { --c: var(--ring-study); }
	legend { display: flex; align-items: center; gap: 8px; float: left; width: 100%; margin-bottom: 10px; padding: 0; font-weight: 640; }
	.dot { width: 10px; height: 10px; border-radius: 50%; background: var(--c); }
	.segmented { clear: both; display: grid; grid-template-columns: repeat(3, 1fr); padding: 3px; border-radius: 11px; background: var(--fill); }
	.segmented label { position: relative; display: grid; min-height: 36px; place-items: center; border-radius: 8px; color: var(--text-secondary); font-size: var(--text-footnote); font-weight: 600; cursor: pointer; transition: background var(--duration-fast) ease, color var(--duration-fast) ease, box-shadow var(--duration-fast) ease; }
	.segmented label.active { color: var(--text); background: var(--segment-active); box-shadow: var(--shadow-s); }
	.segmented label:has(input:focus-visible) { outline: 3px solid var(--focus); }
	.segmented input { position: absolute; opacity: 0; pointer-events: none; }
	.dates { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; }
	.more { margin-top: 22px; padding-top: 14px; border-top: 1px solid var(--separator); }
	.more summary { min-height: 44px; display: flex; align-items: center; color: var(--accent); font-weight: 600; cursor: pointer; }
	.rename { margin-top: 8px; }
	.weight { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
	.more-actions { display: flex; justify-content: flex-end; }
	.delete { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--separator); }
</style>
