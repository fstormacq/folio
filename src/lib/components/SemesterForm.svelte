<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import DateInput from './DateInput.svelte';
	import { submit } from '$lib/client/forms';
	import { semesterErrors } from '$lib/client/semester-rules';
	import { suggestSemester } from '$lib/format';
	import type { Semester } from '$lib/types';

	let { semester = null, action, submitLabel, onDone }: {
		semester?: Semester | null;
		action: string;
		submitLabel: string;
		onDone?: () => void;
	} = $props();

	// The form is created fresh each time its sheet opens, so initial values are captured once.
	const initial = untrack(() => semester);
	let name = $state(initial?.name ?? '');
	let academicYear = $state(initial?.academicYear ?? '');
	let nameTouched = $state(Boolean(initial));
	let dates = $state({
		startDate: initial?.startDate ?? '',
		preBlocusStartDate: initial?.preBlocusStartDate ?? '',
		preBlocusEndDate: initial?.preBlocusEndDate ?? '',
		breakDate: initial?.breakDate ?? '',
		examStartDate: initial?.examStartDate ?? '',
		endDate: initial?.endDate ?? ''
	});
	let showPreBlocus = $state(Boolean(initial?.preBlocusStartDate));

	const errors = $derived(semesterErrors(dates));
	const complete = $derived(Boolean(name.trim() && dates.startDate && dates.breakDate && dates.examStartDate && dates.endDate));
	const valid = $derived(complete && Object.keys(errors).length === 0);

	function onStartChange() {
		const suggestion = dates.startDate ? suggestSemester(dates.startDate) : null;
		if (!suggestion) return;
		if (!nameTouched) name = suggestion.name;
		if (!academicYear) academicYear = suggestion.academicYear;
	}
</script>

<form method="POST" {action} use:enhance={submit({ onSuccess: () => onDone?.() })} class="semester-form">
	{#if semester}<input type="hidden" name="semesterId" value={semester.id} />{/if}

	<div class="form-grid">
		<label class="field">Début des cours
			<DateInput name="startDate" bind:value={dates.startDate} onchange={onStartChange} required />
		</label>
		<label class="field">Début du blocus
			<DateInput name="breakDate" bind:value={dates.breakDate} min={dates.startDate} invalid={Boolean(errors.breakDate)} required />
			{#if errors.breakDate}<span class="field-error">{errors.breakDate}</span>{/if}
		</label>
		<label class="field">Début des examens
			<DateInput name="examStartDate" bind:value={dates.examStartDate} min={dates.breakDate} invalid={Boolean(errors.examStartDate)} required />
			{#if errors.examStartDate}<span class="field-error">{errors.examStartDate}</span>{/if}
		</label>
		<label class="field">Fin des examens
			<DateInput name="endDate" bind:value={dates.endDate} min={dates.examStartDate} invalid={Boolean(errors.endDate)} required />
			{#if errors.endDate}<span class="field-error">{errors.endDate}</span>{/if}
		</label>

		{#if showPreBlocus}
			<label class="field">Début du pré-blocus
				<DateInput name="preBlocusStartDate" bind:value={dates.preBlocusStartDate} invalid={Boolean(errors.preBlocusStartDate)} />
				{#if errors.preBlocusStartDate}<span class="field-error">{errors.preBlocusStartDate}</span>{/if}
			</label>
			<label class="field">Fin du pré-blocus
				<DateInput name="preBlocusEndDate" bind:value={dates.preBlocusEndDate} min={dates.preBlocusStartDate} invalid={Boolean(errors.preBlocusEndDate)} />
				{#if errors.preBlocusEndDate}<span class="field-error">{errors.preBlocusEndDate}</span>{/if}
			</label>
		{:else}
			<div class="wide">
				<button type="button" class="link" onclick={() => (showPreBlocus = true)}>Ajouter un pré-blocus</button>
			</div>
		{/if}

		<label class="field">Nom
			<input name="name" bind:value={name} oninput={() => (nameTouched = true)} placeholder="Q1 2026–2027" maxlength="120" required />
		</label>
		<label class="field"><span>Année académique <span class="optional">facultatif</span></span>
			<input name="academicYear" bind:value={academicYear} placeholder="2026–2027" maxlength="32" />
		</label>
	</div>
	{#if !nameTouched && !semester}<p class="hint auto">Le nom et l’année se remplissent automatiquement d’après la date de début.</p>{/if}

	<div class="form-actions sticky">
		<button type="submit" class="btn" disabled={!valid}>{submitLabel}</button>
	</div>
</form>

<style>
		.auto { margin-top: 10px; }
</style>
