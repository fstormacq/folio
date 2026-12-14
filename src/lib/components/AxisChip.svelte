<script lang="ts">
	import { axisLongLabels, axisLabels, stateLabels } from '$lib/format';
	import type { Axis, ProgressState } from '$lib/types';

	let { axis, status, compact = false }: { axis: Axis; status: ProgressState; compact?: boolean } = $props();
</script>

<span class={`chip ${axis} ${status}`} class:compact title={`${axisLongLabels[axis]} : ${stateLabels[status]}`}>
	<svg viewBox="0 0 24 24" aria-hidden="true">
		<circle class="ring" cx="12" cy="12" r="9.5" />
		{#if status === 'in_progress'}<path class="half" d="M12 2.5a9.5 9.5 0 0 1 0 19z" />{/if}
		{#if status === 'done'}
			<circle class="fill" cx="12" cy="12" r="10.5" />
			<path class="tick" d="M7.4 12.4l3.1 3.1 6.1-6.4" />
		{/if}
	</svg>
	{#if !compact}<span class="label">{axisLabels[axis]}</span>{/if}
</span>

<style>
	.chip { --c: var(--ring-seen); display: inline-grid; justify-items: center; gap: 3px; color: var(--text-tertiary); font-size: 10.5px; font-weight: 650; line-height: 1; }
	.chip.notes { --c: var(--ring-notes); }
	.chip.study { --c: var(--ring-study); }
	.chip.done, .chip.in_progress { color: var(--text-secondary); }
	svg { width: 26px; height: 26px; overflow: visible; }
	.compact svg { width: 18px; height: 18px; }
	.ring { fill: none; stroke: var(--control-border); stroke-width: 1.8; transition: stroke var(--duration-fast) ease; }
	.in_progress .ring { stroke: var(--c); }
	.half { fill: var(--c); opacity: .55; }
	.fill { fill: var(--c); animation: pop 360ms var(--ease-spring); transform-origin: center; }
	.tick { fill: none; stroke: #fff; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 16; animation: draw 340ms 90ms var(--ease-out) both; }
	@keyframes pop { 0% { transform: scale(.6); } 60% { transform: scale(1.12); } 100% { transform: scale(1); } }
	@keyframes draw { from { stroke-dashoffset: 16; } to { stroke-dashoffset: 0; } }
	@media (forced-colors: active) { .fill, .half { fill: Highlight; } .ring { stroke: CanvasText; } }
</style>
