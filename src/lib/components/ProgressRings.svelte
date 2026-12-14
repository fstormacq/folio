<script lang="ts">
	import type { Axis, Progress } from '$lib/types';
	import { axisLabels } from '$lib/format';

	let { progress, size = 120, legend = false, label = 'Progression' }: {
		progress: Progress;
		size?: number;
		legend?: boolean;
		label?: string;
	} = $props();

	const order: Axis[] = ['seen', 'notes', 'study'];
	const stroke = $derived(size >= 96 ? 11 : size >= 56 ? 6.5 : 4.5);
	const gap = $derived(stroke * 0.32);
	const rings = $derived(order.map((axis, index) => {
		const radius = size / 2 - stroke / 2 - index * (stroke + gap);
		const circumference = 2 * Math.PI * radius;
		const percent = progress[axis].percent ?? 0;
		return { axis, radius, circumference, offset: circumference * (1 - Math.min(percent, 100) / 100) };
	}));
	const description = $derived(order.map((axis) => {
		const item = progress[axis];
		return item.percent === null ? `${axisLabels[axis]} : aucun chapitre` : `${axisLabels[axis]} : ${item.done} sur ${item.total}, ${item.percent} %`;
	}).join(' ; '));
</script>

<div class="rings-wrap" class:with-legend={legend}>
	<svg class="rings" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label} — ${description}`}>
		{#each rings as ring (ring.axis)}
			<circle class="track" cx={size / 2} cy={size / 2} r={ring.radius} stroke-width={stroke} />
			<circle
				class={`value ${ring.axis}`}
				cx={size / 2}
				cy={size / 2}
				r={ring.radius}
				stroke-width={stroke}
				stroke-dasharray={ring.circumference}
				stroke-dashoffset={ring.offset}
				style={`--from: ${ring.circumference}`}
			/>
		{/each}
	</svg>
	{#if legend}
		<ul class="legend">
			{#each order as axis (axis)}
				{@const item = progress[axis]}
				<li>
					<span class={`dot ${axis}`} aria-hidden="true"></span>
					<span class="name">{axisLabels[axis]}</span>
					<strong class="numeric">{item.percent === null ? '—' : `${item.percent} %`}</strong>
					<span class="count numeric">{item.total ? `${item.done}/${item.total}` : ''}</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.rings-wrap { display: inline-flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 16px 24px; max-width: 100%; }
	.rings { display: block; flex: 0 0 auto; transform: rotate(-90deg); overflow: visible; }
	circle { fill: none; }
	.track { stroke: var(--ring-track); }
	.value { stroke-linecap: round; transition: stroke-dashoffset var(--duration-slow) var(--ease-out); animation: ring-in 900ms var(--ease-out) both; }
	.value.seen { stroke: var(--ring-seen); }
	.value.notes { stroke: var(--ring-notes); animation-delay: 80ms; }
	.value.study { stroke: var(--ring-study); animation-delay: 160ms; }
	@keyframes ring-in { from { stroke-dashoffset: var(--from); } }
	.legend { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
	.legend li { display: grid; grid-template-columns: 10px minmax(44px, auto) 48px auto; align-items: center; gap: 8px; font-size: var(--text-footnote); }
	.legend strong { font-size: var(--text-body); font-weight: 650; }
	.name { color: var(--text-secondary); }
	.count { color: var(--text-tertiary); font-size: var(--text-caption); }
	.dot { width: 10px; height: 10px; border-radius: 50%; }
	.dot.seen { background: var(--ring-seen); }
	.dot.notes { background: var(--ring-notes); }
	.dot.study { background: var(--ring-study); }
	@media (forced-colors: active) { .value { stroke: Highlight; } .track { stroke: GrayText; } }
</style>
