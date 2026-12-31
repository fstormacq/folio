<script lang="ts">
	import { axisLabels, daysBetween, formatShortDate } from '$lib/format';
	import { chartAxes, progressSteps, type ChartChapter } from '$lib/progress-chart';
	import type { Axis, Progress } from '$lib/types';

	let { chapters, weights, progress, start, examDate, today }: {
		chapters: ChartChapter[];
		weights: Record<string, number>;
		progress: Progress;
		start: string;
		examDate: string;
		today: string;
	} = $props();

	/** Nested like the rings of the course: seen outside, notes in the middle, study at the center. */
	const markerRadius: Record<Axis, number> = { seen: 5.9, notes: 4.1, study: 2.8 };

	let width = $state(640);
	const height = 144;
	const pad = { top: 12, right: 8, bottom: 22, left: 8 };
	const span = $derived(Math.max(1, daysBetween(start, examDate)));
	const x = (date: string) => pad.left + (Math.max(0, Math.min(span, daysBetween(start, date))) / span) * (width - pad.left - pad.right);
	const y = (share: number) => height - pad.bottom - share * (height - pad.top - pad.bottom);

	// The three axes share the same total weight, so a single scale.
	const steps = $derived(progressSteps(chapters, weights, progress.study.totalWeight, { start, examDate, today }));
	const now = $derived(steps[steps.length - 1]);
	// Drawn from today back to the start, so that the dots of the notes line never touch its marker.
	const linePath = (axis: Axis) => `M${x(now.date)} ${y(now[axis])}${steps.slice(0, -1).reverse().map((step) => `V${y(step[axis])}H${x(step.date)}`).join('')}`;
	const description = $derived(chartAxes.map((axis) => `${axisLabels[axis]} : ${progress[axis].percent ?? 0} %`).join(' ; '));
</script>

<!-- Positions are exact, so lines often overlap (all at 0 %, all at 100 %). Each axis keeps its own stroke,
     thin over thick with a surface edge, and its own end marker: large ring, small ring and dot, which form the course rings when they meet. -->
{#snippet line(axis: Axis, d: string)}
	{#if axis !== 'study'}<path class={`edge ${axis}`} {d} />{/if}
	<path class={`line ${axis}`} {d} />
{/snippet}

{#snippet marker(axis: Axis, cx: number, cy: number)}
	<circle class={`marker ${axis}`} {cx} {cy} r={markerRadius[axis]} />
{/snippet}

<figure class="chart">
	<div class="plot" bind:clientWidth={width}>
		<svg {width} {height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Progression du cours. ${description}. La ligne en tirets montre le rythme d’étude à tenir jusqu’à l’examen.`}>
			<line class="grid" x1={pad.left} x2={width - pad.right} y1={y(1)} y2={y(1)} />
			<line class="grid" x1={pad.left} x2={width - pad.right} y1={y(0)} y2={y(0)} />
			{#if today < examDate}
				<line class="target" x1={x(now.date)} y1={y(now.study)} x2={x(examDate)} y2={y(1)} />
			{/if}
			{@render line('study', linePath('study'))}
			{@render line('seen', linePath('seen'))}
			{@render line('notes', linePath('notes'))}
			{#each chartAxes as axis (axis)}{@render marker(axis, x(now.date), y(now[axis]))}{/each}
			<text x={pad.left} y={height - 4}>{formatShortDate(start)}</text>
			<text x={width - pad.right} y={height - 4} text-anchor="end">Examen · {formatShortDate(examDate)}</text>
		</svg>
	</div>
	<figcaption>
		<ul class="legend">
			{#each chartAxes as axis (axis)}
				<li><svg width={25 + markerRadius[axis]} height="16" aria-hidden="true">{@render line(axis, 'M24 8H2')}{@render marker(axis, 24, 8)}</svg>{axisLabels[axis]}</li>
			{/each}
			{#if today < examDate}
				<li><svg width="26" height="16" aria-hidden="true"><line class="target" x1="2" y1="8" x2="24" y2="8" /></svg>Rythme d’étude à tenir</li>
			{/if}
		</ul>
	</figcaption>
</figure>

<style>
	.chart { --seen: var(--ring-seen); --notes: var(--ring-notes); --study: var(--ring-study); --paper: var(--surface); margin: 0; }
	svg { display: block; overflow: visible; }
	path { fill: none; stroke-linejoin: round; stroke-linecap: round; }
	.grid { stroke: var(--separator); stroke-width: 1; }
	.target { stroke: var(--text-tertiary); stroke-width: 1.6; stroke-dasharray: 4 4; }
	.line.study { stroke: var(--study); stroke-width: 2.4; }
	.line.seen { stroke: var(--seen); stroke-width: 1.25; }
	.line.notes { stroke: var(--notes); stroke-width: 2; stroke-dasharray: 0 6; }
	.edge { stroke: var(--paper); }
	.edge.seen { stroke-width: 1.7; }
	.edge.notes { stroke-width: 3.2; stroke-dasharray: 0 6; }
	.marker { fill: var(--paper); stroke-width: 1.2; }
	.marker.seen { stroke: var(--seen); }
	.marker.notes { stroke: var(--notes); }
	.marker.study { fill: var(--study); }
	text { fill: var(--text-tertiary); font-size: 10px; }
	.legend { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 12px 0 0; padding: 0 0 0 6px; list-style: none; color: var(--text-secondary); font-size: var(--text-caption); }
	.legend li { display: inline-flex; align-items: center; gap: 6px; }
	@media (forced-colors: active) {
		.chart { --seen: CanvasText; --notes: CanvasText; --study: Highlight; --paper: Canvas; }
		.target { stroke: GrayText; }
	}
</style>
