<script lang="ts">
	import { daysBetween, formatShortDate } from '$lib/format';

	let { completions, total, start, examDate, today }: {
		completions: { date: string; weight: number }[];
		total: number;
		start: string;
		examDate: string;
		today: string;
	} = $props();

	let width = $state(640);
	const height = 140;
	const pad = { top: 10, right: 8, bottom: 20, left: 8 };
	const span = $derived(Math.max(1, daysBetween(start, examDate)));
	const x = (date: string) => pad.left + (Math.max(0, Math.min(span, daysBetween(start, date))) / span) * (width - pad.left - pad.right);
	const y = (value: number) => height - pad.bottom - (total ? value / total : 0) * (height - pad.top - pad.bottom);

	const sorted = $derived(completions.filter(({ date }) => date <= today).sort((a, b) => a.date.localeCompare(b.date)));
	const line = $derived.by(() => {
		let count = sorted.filter(({ date }) => date < start).reduce((sum, { weight }) => sum + weight, 0);
		const points = [`${x(start)},${y(count)}`];
		for (const { date, weight } of sorted.filter((value) => value.date >= start)) {
			points.push(`${x(date)},${y(count)}`);
			count += weight;
			points.push(`${x(date)},${y(count)}`);
		}
		const end = today < examDate ? today : examDate;
		points.push(`${x(end)},${y(count)}`);
		return { points: points.join(' '), current: count, end };
	});
</script>

<figure class="chart" bind:clientWidth={width}>
	<svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Étude : ${Math.round(total ? (line.current / total) * 100 : 0)} % de la matière. La ligne pointillée montre le rythme à tenir jusqu’à l’examen.`}>
		<line class="grid" x1={pad.left} x2={width - pad.right} y1={y(total)} y2={y(total)} />
		<line class="grid" x1={pad.left} x2={width - pad.right} y1={y(0)} y2={y(0)} />
		{#if today < examDate}
			<line class="target" x1={x(line.end)} y1={y(line.current)} x2={x(examDate)} y2={y(total)} />
		{/if}
		<polyline class="done" points={line.points} />
		<circle class="now" cx={x(line.end)} cy={y(line.current)} r="4" />
		<text x={pad.left} y={height - 4}>{formatShortDate(start)}</text>
		<text x={width - pad.right} y={height - 4} text-anchor="end">Examen · {formatShortDate(examDate)}</text>
	</svg>
</figure>

<style>
	.chart { margin: 0; }
	svg { display: block; overflow: visible; }
	.grid { stroke: var(--separator); stroke-width: 1; }
	.target { stroke: var(--text-tertiary); stroke-width: 1.6; stroke-dasharray: 4 4; }
	.done { fill: none; stroke: var(--ring-study); stroke-width: 2.4; stroke-linejoin: round; stroke-linecap: round; }
	.now { fill: var(--ring-study); stroke: var(--surface); stroke-width: 2; }
	text { fill: var(--text-tertiary); font-size: 10px; }
</style>
