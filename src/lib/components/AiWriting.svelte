<script lang="ts">
	/** "The model is writing" state: breathing sparkle, label with a soft highlight sweep, optional skeleton bars. Spans only, valid anywhere. */
	import { shuffled } from '$lib/client/writing-phrases';

	/** phrases: lines shown in turn, in a random order, after the label (which the server renders). */
	let { label, lines = 0, phrases = [] }: { label: string; lines?: number; phrases?: readonly string[] } = $props();

	const slowLabel = 'Toujours en cours, le modèle prend son temps…';
	const widths = ['100%', '92%', '64%', '84%', '48%'];
	let current = $state<string | null>(null);

	$effect(() => {
		current = null;
		if (!phrases.length) {
			const timer = setTimeout(() => (current = slowLabel), 10_000);
			return () => clearTimeout(timer);
		}
		// Random lines only once in the browser: the server and hydration both show the label.
		const order = shuffled(phrases);
		let index = 0;
		const next = () => (current = order[index++ % order.length]);
		const first = setTimeout(next, 1_600);
		const timer = setInterval(next, 5_000);
		return () => {
			clearTimeout(first);
			clearInterval(timer);
		};
	});
</script>

<span class="writing">
	<span class="row">
		<svg class="sparkle" viewBox="0 0 24 24" aria-hidden="true">
			<path d="M10 3c.6 4.4 2.6 6.4 7 7-4.4.6-6.4 2.6-7 7-.6-4.4-2.6-6.4-7-7 4.4-.6 6.4-2.6 7-7z" />
			<path class="tiny" d="M19 15c.3 2 1.2 2.9 3 3.2-1.8.3-2.7 1.2-3 3.2-.3-2-1.2-2.9-3-3.2 1.8-.3 2.7-1.2 3-3.2z" />
		</svg>
		<!-- Screen readers get the fixed label only, not a new line every few seconds. -->
		<span class="sr-only">{label}</span>
		{#key current}<span class="label" aria-hidden="true">{current ?? label}</span>{/key}
	</span>
	{#if lines > 0}
		<span class="bars" aria-hidden="true">
			{#each { length: lines } as _, index (index)}
				<span class="bar" style:width={widths[index % widths.length]} style:animation-delay={`${index * 160}ms`}></span>
			{/each}
		</span>
	{/if}
</span>

<style>
	.writing { display: grid; gap: 12px; min-width: 0; }
	.row { display: flex; align-items: center; gap: 7px; min-height: 20px; color: var(--accent); }
	.sparkle { width: 16px; height: 16px; flex: 0 0 16px; fill: currentColor; transform-origin: 40% 40%; animation: breathe 2.4s ease-in-out infinite; }
	.sparkle .tiny { opacity: .7; }
	/* The visible window is 40% of the gradient: the highlight stays between 40% and 60% so the loop has no jump. */
	.label {
		font-size: var(--text-footnote);
		font-weight: 600;
		color: transparent;
		background: linear-gradient(90deg, var(--text-secondary) 40%, var(--accent) 48%, color-mix(in srgb, var(--accent) 60%, var(--ring-notes)) 52%, var(--text-secondary) 60%) 100% 0 / 250% 100% no-repeat;
		-webkit-background-clip: text;
		background-clip: text;
		animation: sweep 2.2s linear infinite, fade var(--duration) var(--ease-out);
	}
	.bars { display: grid; gap: 10px; }
	.bar { display: block; height: 12px; max-width: 100%; border-radius: 6px; background: linear-gradient(90deg, var(--fill) 0%, var(--fill-strong) 50%, var(--fill) 100%) 100% 0 / 200% 100%; animation: shimmer 1.8s ease-in-out infinite; }
	@keyframes breathe { 0%, 100% { opacity: .65; transform: scale(.88); } 50% { opacity: 1; transform: scale(1.08); } }
	@keyframes sweep { from { background-position: 100% 0; } to { background-position: 0 0; } }
	@keyframes fade { from { opacity: 0; } }
	@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
	@media (prefers-reduced-motion: reduce) {
		.sparkle, .bar { animation: none; }
		.label { animation: none; color: var(--text-secondary); background: none; }
	}
	@media (forced-colors: active) {
		.label { color: CanvasText; background: none; -webkit-text-fill-color: CanvasText; }
		.sparkle { fill: CanvasText; }
	}
</style>
