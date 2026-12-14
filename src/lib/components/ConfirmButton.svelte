<script lang="ts">
	import { enhance } from '$app/forms';
	import type { Snippet } from 'svelte';
	import Sheet from './Sheet.svelte';
	import { submit } from '$lib/client/forms';

	let { action, fields, title, message, confirmLabel, label, buttonClass = 'btn danger secondary', children }: {
		action: string;
		fields: Record<string, string | string[]>;
		title: string;
		message: string;
		confirmLabel: string;
		label?: string;
		buttonClass?: string;
		children?: Snippet;
	} = $props();

	let open = $state(false);
</script>

<button type="button" class={buttonClass} onclick={() => (open = true)}>
	{#if children}{@render children()}{:else}{label}{/if}
</button>

<Sheet bind:open {title} size="s">
	<p class="message">{message}</p>
	<form method="POST" {action} use:enhance={submit({ onSuccess: () => (open = false) })} class="confirm-actions">
		{#each Object.entries(fields) as [name, value] (name)}
			{#if Array.isArray(value)}
				{#each value as item (item)}<input type="hidden" {name} value={item} />{/each}
			{:else}
				<input type="hidden" {name} {value} />
			{/if}
		{/each}
		<button type="button" class="btn secondary" onclick={() => (open = false)}>Annuler</button>
		<button type="submit" class="btn danger">{confirmLabel}</button>
	</form>
</Sheet>

<style>
	.message { color: var(--text-secondary); }
	.confirm-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 22px; }
	@media (max-width: 720px) { .confirm-actions :global(.btn) { flex: 1; } }
</style>
