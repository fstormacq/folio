<script lang="ts">
	import type { Snippet } from 'svelte';

	let { open = $bindable(false), title, subtitle, headerAction, children, footer, size = 'm' }: {
		open?: boolean;
		title: string;
		subtitle?: string;
		/** Button shown in the header, before the close button. */
		headerAction?: Snippet;
		children: Snippet;
		footer?: Snippet;
		size?: 's' | 'm' | 'l';
	} = $props();

	let dialog: HTMLDialogElement | undefined = $state();

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		if (!open && dialog.open) dialog.close();
	});

	function onBackdrop(event: MouseEvent) {
		if (event.target === dialog) open = false;
	}
</script>

<dialog bind:this={dialog} class={`sheet size-${size}`} onclose={() => (open = false)} onclick={onBackdrop} aria-label={title}>
	{#if open}
		<!-- With a header action, the sheet itself takes the first focus: Safari would frame the button, even after a click. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (never above -1) -->
		<div class="sheet-body" tabindex={headerAction ? -1 : undefined} autofocus={headerAction ? true : undefined}>
			<header class="sheet-header" class:with-action={headerAction}>
				<span class="grabber" aria-hidden="true"></span>
				<div>
					<h2>{title}</h2>
					{#if subtitle}<p class="footnote">{subtitle}</p>{/if}
				</div>
				{#if headerAction}<div class="header-action">{@render headerAction()}</div>{/if}
				<button type="button" class="close" aria-label="Fermer" onclick={() => (open = false)}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg>
				</button>
			</header>
			<div class="sheet-content">{@render children()}</div>
			{#if footer}<footer class="sheet-footer">{@render footer()}</footer>{/if}
		</div>
	{/if}
</dialog>

<style>
	.sheet { width: min(560px, calc(100vw - 32px)); max-width: none; max-height: min(86dvh, 820px); padding: 0; border: 1px solid var(--material-border); border-radius: var(--radius-xl); color: var(--text); background: var(--bg-elevated); box-shadow: var(--shadow-l); overflow: hidden; }
	.size-s { width: min(420px, calc(100vw - 32px)); }
	.size-l { width: min(720px, calc(100vw - 32px)); }
	.sheet[open] { display: flex; animation: sheet-in var(--duration) var(--ease-out); }
	.sheet::backdrop { background: rgb(10 6 20 / 36%); backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); animation: fade var(--duration) ease; }
	.sheet-body { display: flex; flex-direction: column; width: 100%; min-height: 0; }
	.sheet-header { position: relative; display: flex; justify-content: space-between; align-items: start; gap: 12px; padding: 22px 20px 6px 24px; }
	.sheet-header h2 { font-size: 19px; letter-spacing: -.012em; }
	.sheet-header p { margin-top: 2px; }
	.sheet-body[tabindex] { outline: none; }
	/* A long title wraps instead of pushing the action out of the sheet. */
	.with-action > div:first-of-type { flex: 1; min-width: 0; overflow-wrap: anywhere; }
	.header-action { flex: none; }
	.grabber { display: none; }
	.close { display: grid; width: 32px; height: 32px; flex: 0 0 32px; place-items: center; padding: 0; border: 0; border-radius: 50%; color: var(--text-secondary); background: var(--fill); }
	.close:hover { background: var(--fill-strong); }
	.close svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; }
	.sheet-content { min-height: 0; padding: 14px 24px 24px; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
	/* Primary actions stay reachable at the bottom of long forms. */
	.sheet-content :global(.form-actions.sticky) { position: sticky; z-index: 2; bottom: -24px; margin: 20px -24px -24px; padding: 12px 24px calc(14px + env(safe-area-inset-bottom)); border-top: 1px solid var(--separator); background: color-mix(in srgb, var(--bg-elevated) 92%, transparent); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); }
	.sheet-footer { display: flex; justify-content: flex-end; gap: 8px; padding: 14px 24px calc(18px + env(safe-area-inset-bottom)); border-top: 1px solid var(--separator); }
	@keyframes sheet-in { from { opacity: 0; transform: translateY(16px) scale(.98); } to { opacity: 1; transform: none; } }
	@keyframes fade { from { opacity: 0; } to { opacity: 1; } }

	@media (max-width: 720px) {
		.sheet, .size-s, .size-l { width: 100%; max-height: calc(100dvh - 44px - env(safe-area-inset-top)); margin: auto 0 0; border-radius: var(--radius-xl) var(--radius-xl) 0 0; border-bottom: 0; }
		.sheet[open] { animation: sheet-up var(--duration) var(--ease-out); }
		.grabber { position: absolute; top: 7px; left: 50%; display: block; width: 36px; height: 5px; border-radius: 3px; background: var(--fill-strong); transform: translateX(-50%); }
		.sheet-content { padding: 10px 18px 22px; }
		.sheet-content :global(.form-actions.sticky) { bottom: -22px; margin: 18px -18px -22px; padding-inline: 18px; }
		.sheet-content :global(.form-actions.sticky .btn) { flex: 1; min-height: 42px; border-radius: 11px; font-size: 15px; }
		.sheet-header h2 { font-size: 18px; }
		.sheet-header { padding: 22px 16px 4px 18px; }
		.sheet-footer { padding-inline: 18px; }
		.sheet-footer :global(.btn) { flex: 1; }
		@keyframes sheet-up { from { transform: translateY(100%); } to { transform: none; } }
	}
</style>
