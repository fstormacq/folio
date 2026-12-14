<script lang="ts">
	import { dismissToast, toasts } from '$lib/client/toast.svelte';
</script>

<div class="toasts" aria-live="polite" aria-atomic="false">
	{#each toasts as item (item.id)}
		<div class="toast" class:error={item.tone === 'error'} role={item.tone === 'error' ? 'alert' : 'status'}>
			{#if item.tone !== 'error'}
				<svg class="check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" /></svg>
			{/if}
			<span>{item.message}</span>
			{#if item.action}
				<button type="button" onclick={() => { item.action?.run(); dismissToast(item.id); }}>{item.action.label}</button>
			{/if}
		</div>
	{/each}
</div>

<style>
	.toasts { position: fixed; z-index: 100; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom)); display: grid; justify-items: center; gap: 8px; width: min(440px, calc(100vw - 24px)); transform: translateX(-50%); pointer-events: none; }
	.toast { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 8px 10px 8px 16px; border: 1px solid var(--material-border); border-radius: 999px; color: var(--text); background: var(--material); box-shadow: var(--shadow-m); backdrop-filter: saturate(180%) blur(20px); -webkit-backdrop-filter: saturate(180%) blur(20px); font-size: var(--text-footnote); font-weight: 600; pointer-events: auto; animation: toast-in var(--duration) var(--ease-spring); }
	.toast span { padding-right: 6px; }
	.toast.error { color: var(--danger); background: color-mix(in srgb, var(--danger-soft) 92%, transparent); }
	.check { width: 18px; height: 18px; fill: none; stroke: var(--success); stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 24; animation: draw 420ms 80ms var(--ease-out) both; }
	button { min-height: 32px; padding: 0 12px; border: 0; border-radius: 999px; color: var(--accent); background: var(--fill); font-size: var(--text-footnote); font-weight: 650; }
	@keyframes toast-in { from { opacity: 0; transform: translateY(12px) scale(.96); } to { opacity: 1; transform: none; } }
	@keyframes draw { from { stroke-dashoffset: 24; } to { stroke-dashoffset: 0; } }
	@media (max-width: 720px) { .toasts { bottom: calc(84px + env(safe-area-inset-bottom)); } }
</style>
