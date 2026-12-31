<script lang="ts">
	import { tick, untrack } from 'svelte';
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

	// The sheet shows one view at a time: progress (always first), or the edit form.
	let editing = $state(false);
	let error = $state('');
	let view: HTMLElement | undefined = $state();
	let editView: HTMLElement | undefined = $state();
	let editButton: HTMLButtonElement | undefined = $state();
	$effect(() => { if (!open) editing = false; });

	async function showEdit() {
		error = '';
		editing = true;
		await tick();
		view?.scrollIntoView({ block: 'start' });
		editView?.focus({ preventScroll: true });
	}

	async function showProgress() {
		// A save can finish after « Retour » or after the sheet was closed: leave the focus alone.
		if (!editing) return;
		editing = false;
		await tick();
		view?.scrollIntoView({ block: 'start' });
		editButton?.focus({ preventScroll: true });
	}

	function choose(axis: Axis, status: ProgressState) {
		const item = draft[axis];
		if (status === 'not_started') { item.startedOn = ''; item.completedOn = ''; }
		if (status === 'in_progress') { item.startedOn ||= today; item.completedOn = ''; }
		if (status === 'done') item.completedOn ||= today;
		item.status = status;
	}
</script>

<Sheet bind:open title={editing ? 'Modifier le chapitre' : chapter.title} subtitle={editing ? undefined : (chapter.description ?? undefined)}>
	{#snippet headerAction()}
		{#if editing}
			<button class="btn small secondary switch" type="button" onclick={showProgress}>Retour</button>
		{:else}
			<button class="btn small secondary switch" type="button" onclick={showEdit} bind:this={editButton}>Modifier</button>
		{/if}
	{/snippet}

	<div class="view" bind:this={view}>
		{#if editing}
			<div class="edit" role="group" aria-label="Modifier le chapitre" tabindex="-1" bind:this={editView}>
				<form method="POST" action="?/updateChapter" use:enhance={submit({ reset: false, optimistic: () => { error = ''; }, onSuccess: showProgress, onError: (message) => (error = message) })} class="stack">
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
					{#if error}<p class="error-banner" role="alert">{error}</p>{/if}
					<div class="edit-actions"><button class="btn" type="submit">Enregistrer</button></div>
				</form>
				<div class="delete">
					<ConfirmButton action="?/deleteChapter" fields={{ chapterId: chapter.id }} title="Supprimer ce chapitre ?" message={`« ${chapter.title} » et sa progression seront définitivement supprimés.`} confirmLabel="Supprimer" label="Supprimer le chapitre" />
				</div>
			</div>
		{:else}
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
		{/if}
	</div>
</Sheet>

<style>
	/* Same height as the close button, so that the header reads as one line. */
	.btn.switch { min-height: 32px; padding: 0 12px; border-radius: 999px; }
	.view { scroll-margin-top: 14px; }
	.edit { outline: none; }
	.complete { margin-bottom: 18px; }
	.complete svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
	.progress-form { display: grid; gap: 14px; }
	.axis { --c: var(--ring-seen); min-width: 0; margin: 0; padding: 14px; border: 0; border-radius: var(--radius-m); background: var(--surface-secondary); }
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
	/* With a mouse, DateInput writes the date in full: wide enough for the longest one, stacked when two do not fit. */
	@media (pointer: fine) { .dates { grid-template-columns: repeat(2, minmax(max-content, 1fr)); column-gap: 6px; } }
	@media (pointer: fine) and (max-width: 560px) { .dates { grid-template-columns: minmax(0, 1fr); } }
	.weight { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
	.edit-actions { display: flex; justify-content: flex-end; }
	.delete { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--separator); }
</style>
