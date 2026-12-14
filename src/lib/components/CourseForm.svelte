<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import DateInput from './DateInput.svelte';
	import { submit } from '$lib/client/forms';
	import type { CourseSummary } from '$lib/types';

	let { course = null, semesterId = null, action, submitLabel, minExamDate, fallbackExamDate, onDone }: {
		course?: CourseSummary | null;
		semesterId?: string | null;
		action: string;
		submitLabel: string;
		minExamDate?: string;
		fallbackExamDate?: string;
		onDone?: () => void;
	} = $props();

	const initial = untrack(() => course);
	let showDetails = $state(Boolean(initial && (initial.universityCode || initial.credits !== null || initial.description)));
</script>

<form method="POST" {action} use:enhance={submit({ onSuccess: () => onDone?.() })}>
	{#if course}<input type="hidden" name="courseId" value={course.id} />{/if}
	{#if semesterId}<input type="hidden" name="semesterId" value={semesterId} />{/if}

	<div class="form-grid">
		<label class="field wide">Nom du cours
			<input name="name" value={initial?.name ?? ''} maxlength="160" placeholder="Ex. Analyse II" required />
		</label>
		<label class="field"><span>Date de l’examen <span class="optional">facultatif</span></span>
			<DateInput name="examDate" value={initial?.examDate ?? ''} min={minExamDate} />
		</label>
		<label class="field"><span>Heure <span class="optional">facultatif</span></span>
			<input type="time" name="examTime" value={initial?.examTime ?? ''} />
		</label>
		{#if fallbackExamDate && !initial?.examDate}
			<p class="hint wide">Sans date, Folio compte jusqu’au début de la session.</p>
		{/if}
		<label class="field wide"><span>Nombre total de chapitres prévu <span class="optional">facultatif</span></span>
			<input type="number" name="expectedChapterCount" inputmode="numeric" min="1" max="500" step="1" value={initial?.expectedChapterCount ?? ''} placeholder="Ex. 12" />
			<span class="hint">Rend le rythme juste avant d’avoir ajouté tous les chapitres.</span>
		</label>

		{#if showDetails}
			<label class="field"><span>Code <span class="optional">facultatif</span></span>
				<input name="universityCode" maxlength="80" value={initial?.universityCode ?? ''} placeholder="Ex. LINFO1121" />
			</label>
			<label class="field"><span>Crédits <span class="optional">facultatif</span></span>
				<input name="credits" inputmode="decimal" maxlength="32" value={initial?.credits ?? ''} placeholder="Ex. 5" />
			</label>
			<label class="field wide"><span>Description <span class="optional">facultatif</span></span>
				<textarea name="description" maxlength="2000" rows="3">{initial?.description ?? ''}</textarea>
			</label>
		{:else}
			<div class="wide"><button type="button" class="link" onclick={() => (showDetails = true)}>Ajouter un code, des crédits ou une description</button></div>
		{/if}
	</div>

	<div class="form-actions sticky">
		<button type="submit" class="btn">{submitLabel}</button>
	</div>
</form>
