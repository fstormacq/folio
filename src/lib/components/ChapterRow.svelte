<script lang="ts">
	import { enhance } from '$app/forms';
	import AxisChip from './AxisChip.svelte';
	import { weightCaption } from './ChapterWeights.svelte';
	import { postAction, submit } from '$lib/client/forms';
	import { toast } from '$lib/client/toast.svelte';
	import { axisLongLabels, nextState, stateLabels } from '$lib/format';
	import type { Axis, Chapter, ProgressState } from '$lib/types';

	let { chapter, index, count, selecting, selected, onOpen, onToggle }: {
		chapter: Chapter;
		index: number;
		count: number;
		selecting: boolean;
		selected: boolean;
		onOpen: () => void;
		onToggle: () => void;
	} = $props();

	const axes: Axis[] = ['seen', 'notes', 'study'];
	const weight = $derived(weightCaption(chapter));
	let pending = $state<Partial<Record<Axis, ProgressState>>>({});
	const statusOf = (axis: Axis) => pending[axis] ?? chapter[`${axis}Status`];
	const allDone = $derived(axes.every((axis) => statusOf(axis) === 'done'));

	function cycle(axis: Axis) {
		let previous = { status: 'not_started' as ProgressState, startedOn: '', completedOn: '' };
		return submit({
			announce: false,
			optimistic: (data) => {
				previous = { status: chapter[`${axis}Status`], startedOn: chapter[`${axis}StartedOn`] ?? '', completedOn: chapter[`${axis}CompletedOn`] ?? '' };
				pending[axis] = data.get('status') as ProgressState;
				return () => delete pending[axis];
			},
			onSuccess: () => {
				const next = pending[axis];
				delete pending[axis];
				if (next === 'not_started' && previous.status === 'done') {
					toast(`${axisLongLabels[axis]} : remis à zéro`, {
						action: { label: 'Annuler', run: () => void postAction('updateChapterAxis', { chapterId: chapter.id, axis, ...previous }) }
					});
				}
			}
		});
	}
</script>

<div class="row" class:selected class:done={allDone} id={`chapter-${chapter.id}`}>
	{#if selecting}
		<label class="select">
			<input type="checkbox" checked={selected} onchange={onToggle} aria-label={`Sélectionner ${chapter.title}`} />
		</label>
	{/if}
	<button type="button" class="title" onclick={selecting ? onToggle : onOpen}>
		<span class="index numeric" aria-hidden="true">{index + 1}</span>
		<span class="copy">
			<strong>{chapter.title}</strong>
			{#if chapter.description}<span class="desc">{chapter.description}</span>{/if}
			{#if weight}<span class="desc numeric">{weight}</span>{/if}
		</span>
	</button>
	{#if selecting}
		<div class="move">
			<form method="POST" action="?/moveChapter" use:enhance={submit({ announce: false })}>
				<input type="hidden" name="chapterId" value={chapter.id} />
				<button class="icon-btn" name="direction" value="up" disabled={index === 0} aria-label={`Monter ${chapter.title}`}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 14l6-6 6 6" /></svg>
				</button>
				<button class="icon-btn" name="direction" value="down" disabled={index === count - 1} aria-label={`Descendre ${chapter.title}`}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 10l6 6 6-6" /></svg>
				</button>
			</form>
		</div>
	{:else}
		<div class="chips">
			{#each axes as axis (axis)}
				{@const status = statusOf(axis)}
				<form method="POST" action="?/updateChapterAxis" use:enhance={cycle(axis)}>
					<input type="hidden" name="chapterId" value={chapter.id} />
					<input type="hidden" name="axis" value={axis} />
					<button class="chip-btn" name="status" value={nextState[status]} aria-label={`${axisLongLabels[axis]} : ${stateLabels[status]}. Passer à ${stateLabels[nextState[status]]}`}>
						<AxisChip {axis} {status} />
					</button>
				</form>
			{/each}
		</div>
	{/if}
</div>

<style>
	.row { display: flex; align-items: center; gap: 8px; min-height: 64px; padding: 6px 10px 6px 6px; transition: background var(--duration-fast) ease; }
	.row.selected { background: var(--accent-soft); }
	.select { display: grid; width: 40px; height: 44px; flex: 0 0 40px; place-items: center; cursor: pointer; }
	.title { display: flex; flex: 1; align-items: center; gap: 12px; min-width: 0; min-height: 52px; padding: 6px 10px; border: 0; border-radius: var(--radius-s); background: transparent; text-align: left; }
	.title:hover { background: var(--fill); }
	.index { display: grid; width: 26px; height: 26px; flex: 0 0 26px; place-items: center; border-radius: 8px; color: var(--text-secondary); background: var(--fill); font-size: 12px; font-weight: 650; }
	.copy { display: grid; min-width: 0; }
	.copy strong { overflow: hidden; font-size: var(--text-body); font-weight: 560; text-overflow: ellipsis; white-space: nowrap; }
	.done .copy strong { color: var(--text-secondary); }
	.desc { overflow: hidden; color: var(--text-secondary); font-size: var(--text-caption); text-overflow: ellipsis; white-space: nowrap; }
	.chips { display: flex; gap: 2px; }
	.chips form, .move form { margin: 0; }
	.move form { display: flex; }
	.move svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
	.chip-btn { display: grid; width: 50px; min-height: 52px; place-items: center; padding: 0; border: 0; border-radius: var(--radius-s); background: transparent; transition: transform var(--duration-fast) var(--ease-spring), background var(--duration-fast) ease; }
	.chip-btn:hover { background: var(--fill); }
	.chip-btn:active { transform: scale(.88); }
	@media (max-width: 720px) {
		.row { padding-right: 4px; }
		.chip-btn { width: 44px; }
		.index { display: none; }
		.title { padding: 6px 8px; }
	}
</style>
