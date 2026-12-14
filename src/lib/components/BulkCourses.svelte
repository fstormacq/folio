<script lang="ts">
	import { enhance } from '$app/forms';
	import { submit } from '$lib/client/forms';
	import { splitPreview } from '$lib/format';

	let { semesterId, submitLabel = 'Ajouter', onDone }: { semesterId: string; submitLabel?: string; onDone?: () => void } = $props();
	let names = $state('');
	const count = $derived(splitPreview(names).length);
</script>

<form method="POST" action="?/createCourses" use:enhance={submit({ onSuccess: () => { names = ''; onDone?.(); } })}>
	<input type="hidden" name="semesterId" value={semesterId} />
	<label class="field">Un cours par ligne
		<textarea name="names" bind:value={names} rows="6" placeholder={'Analyse II\nAlgorithmique\nPhysique générale'} required></textarea>
	</label>
	<div class="form-actions">
		<button class="btn" type="submit" disabled={count === 0}>{count > 1 ? `${submitLabel} ${count} cours` : submitLabel}</button>
	</div>
</form>
