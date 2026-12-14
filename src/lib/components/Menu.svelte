<script lang="ts">
	import type { Snippet } from 'svelte';

	let { trigger, children, label, align = 'end' }: { trigger: Snippet; children: Snippet<[() => void]>; label: string; align?: 'start' | 'end' } = $props();

	let open = $state(false);
	let root: HTMLDivElement | undefined = $state();
	const close = () => (open = false);

	$effect(() => {
		if (!open) return;
		const onPointer = (event: PointerEvent) => { if (root && !root.contains(event.target as Node)) close(); };
		const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { close(); root?.querySelector<HTMLButtonElement>('.menu-trigger')?.focus(); } };
		document.addEventListener('pointerdown', onPointer);
		document.addEventListener('keydown', onKey);
		return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey); };
	});
</script>

<div class="menu" bind:this={root}>
	<button type="button" class="menu-trigger" aria-haspopup="true" aria-expanded={open} aria-label={label} onclick={() => (open = !open)}>
		{@render trigger()}
	</button>
	{#if open}
		<div class="menu-panel" class:start={align === 'start'} role="menu" tabindex="-1">{@render children(close)}</div>
	{/if}
</div>

<style>
	.menu { position: relative; }
	.menu-trigger { display: inline-flex; align-items: center; gap: 5px; min-height: 34px; max-width: 280px; padding: 0 10px; border: 0; border-radius: 999px; color: var(--text); background: transparent; font-weight: 600; }
	.menu-trigger:hover, .menu-trigger[aria-expanded="true"] { background: var(--fill); }
	.menu-panel { position: absolute; z-index: 60; top: calc(100% + 6px); right: 0; min-width: 248px; max-width: min(340px, calc(100vw - 24px)); padding: 6px; border: 1px solid var(--material-border); border-radius: var(--radius-m); background: var(--bg-elevated); box-shadow: var(--shadow-l); transform-origin: top right; animation: pop var(--duration-fast) var(--ease-spring); }
	.menu-panel.start { right: auto; left: 0; transform-origin: top left; }
	.menu-panel :global(.menu-item) { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 40px; padding: 8px 12px; border: 0; border-radius: 9px; color: var(--text); background: transparent; font-size: var(--text-body); text-align: left; text-decoration: none; }
	.menu-panel :global(.menu-item:hover), .menu-panel :global(.menu-item:focus-visible) { background: var(--fill); outline: none; }
	.menu-panel :global(.menu-item .check) { width: 16px; color: var(--accent); }
	.menu-panel :global(.menu-sep) { height: 1px; margin: 6px 8px; background: var(--separator); }
	.menu-panel :global(.menu-label) { padding: 6px 12px 2px; color: var(--text-tertiary); font-size: var(--text-caption); font-weight: 600; }
	.menu-panel :global(form) { margin: 0; }
	@keyframes pop { from { opacity: 0; transform: scale(.94); } to { opacity: 1; transform: none; } }
</style>
