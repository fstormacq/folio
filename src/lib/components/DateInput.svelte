<script lang="ts">
	import { onMount } from 'svelte';

	/**
	 * Date field. Pointer devices (macOS, Windows) get a Folio calendar popover;
	 * touch devices and the no-JS page keep the native picker (iOS wheel), which is excellent there.
	 * The submitted value is always an ISO date (YYYY-MM-DD) under `name`.
	 */
	let {
		name,
		value = $bindable(''),
		min,
		max,
		required = false,
		id,
		invalid = false,
		placeholder = 'Choisir une date',
		onchange
	}: {
		name: string;
		value?: string;
		min?: string;
		max?: string;
		required?: boolean;
		id?: string;
		invalid?: boolean;
		placeholder?: string;
		onchange?: (value: string) => void;
	} = $props();

	let Picker = $state.raw<typeof import('./DatePicker.svelte').default>();

	onMount(() => {
		if (!matchMedia('(pointer: fine)').matches) return;
		let mounted = true;
		import('./DatePicker.svelte').then(
			(module) => {
				if (mounted) Picker = module.default;
			},
			() => {} // chunk unavailable: keep the native input
		);
		return () => {
			mounted = false;
		};
	});
</script>

{#if Picker}
	<Picker {name} bind:value {min} {max} {required} {id} {invalid} {placeholder} {onchange} />
{:else}
	<input type="date" {id} {name} bind:value {min} {max} {required} aria-invalid={invalid || undefined} onchange={() => onchange?.(value)} />
{/if}
