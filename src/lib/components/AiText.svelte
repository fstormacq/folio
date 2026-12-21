<script lang="ts">
	/** Text that, when freshly generated, is revealed word by word (fade, soft blur, small rise). */
	let { text, animate = false }: { text: string; animate?: boolean } = $props();

	const words = $derived(text.split(/\s+/).filter(Boolean));
	// Whole reveal stays under ~1.6 s whatever the length.
	const step = $derived(Math.min(40, 1100 / Math.max(words.length, 1)));
</script>

{#if animate}
	{#each words as word, index (index)}<span class="word" style:--i={index} style:--step={`${step}ms`}>{word}</span>{#if index < words.length - 1}{' '}{/if}{/each}
{:else}
	{text}
{/if}

<style>
	.word { display: inline-block; animation: word-in var(--duration-slow) var(--ease-out) both; animation-delay: calc(var(--i) * var(--step)); }
	@keyframes word-in { from { opacity: 0; filter: blur(4px); transform: translateY(3px); } }
	@media (prefers-reduced-motion: reduce) { .word { animation: none; } }
</style>
