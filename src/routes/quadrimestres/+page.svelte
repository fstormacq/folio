<script lang="ts">
	import { enhance } from '$app/forms';
	import Sheet from '$lib/components/Sheet.svelte';
	import SemesterForm from '$lib/components/SemesterForm.svelte';
	import ConfirmButton from '$lib/components/ConfirmButton.svelte';
	import { submit } from '$lib/client/forms';
	import { formatShortDate, plural } from '$lib/format';
	import type { Semester } from '$lib/types';

	let { data } = $props();

	type Detail = (typeof data.details)[number];
	const sorted = $derived([...data.details].sort((a, b) => b.startDate.localeCompare(a.startDate)));
	const current = $derived(sorted.filter((semester) => !semester.isArchived));
	const archived = $derived(sorted.filter((semester) => semester.isArchived));
	const activeId = $derived(data.activeSemester?.id ?? null);

	let createOpen = $state(false);
	let editing = $state<Semester | null>(null);
	let editOpen = $state(false);

	function edit(semester: Detail) {
		editing = semester;
		editOpen = true;
	}

	function stateOf(semester: Detail) {
		if (data.today < semester.startDate) return 'À venir';
		if (data.today > semester.endDate) return 'Terminé';
		return 'En cours';
	}
</script>

<svelte:head><title>Quadrimestres · Folio</title></svelte:head>

{#snippet semesterCard(semester: Detail)}
	<article class="card semester" class:active={semester.id === activeId}>
		<div class="top">
			<div class="copy">
				<h3>{semester.name}</h3>
				<p class="caption numeric">{formatShortDate(semester.startDate)} – {formatShortDate(semester.endDate)}{semester.academicYear ? ` · ${semester.academicYear}` : ''}</p>
			</div>
			{#if semester.id === activeId}<span class="pill accent">Affiché</span>{:else}<span class="pill neutral">{stateOf(semester)}</span>{/if}
		</div>
		<p class="footnote">{plural(semester.courseCount, 'cours', 'cours')} · {plural(semester.chapterCount, 'chapitre')}</p>
		<div class="actions">
			{#if semester.id !== activeId}
				<form method="POST" action="?/selectSemester" use:enhance={submit({ announce: false })}>
					<input type="hidden" name="semesterId" value={semester.id} />
					<button class="btn small" type="submit">Afficher</button>
				</form>
			{/if}
			<button class="btn small secondary" type="button" onclick={() => edit(semester)}>Modifier</button>
			<form method="POST" action="?/archiveSemester" use:enhance={submit()}>
				<input type="hidden" name="semesterId" value={semester.id} />
				<input type="hidden" name="archived" value={semester.isArchived ? 'false' : 'true'} />
				<button class="btn small secondary" type="submit">{semester.isArchived ? 'Restaurer' : 'Archiver'}</button>
			</form>
			<ConfirmButton
				action="?/deleteSemester"
				fields={{ semesterId: semester.id }}
				title={`Supprimer « ${semester.name} » ?`}
				message={`Ses ${plural(semester.courseCount, 'cours', 'cours')} et ${plural(semester.chapterCount, 'chapitre')} seront définitivement supprimés. Cette action est irréversible.`}
				confirmLabel="Supprimer définitivement"
				label="Supprimer"
				buttonClass="btn small danger secondary"
			/>
		</div>
	</article>
{/snippet}

<main class="page">
	<header class="page-title title-row">
		<div>
			<h1>Quadrimestres</h1>
			<p class="subtitle">Choisis celui que tu suis, prépare le suivant.</p>
		</div>
		<button class="btn" type="button" onclick={() => (createOpen = true)}>Nouveau quadrimestre</button>
	</header>

	{#if sorted.length === 0}
		<div class="card card-pad empty">
			<p>Aucun quadrimestre. Crée le premier pour commencer.</p>
		</div>
	{:else}
		<div class="grid">
			{#each current as semester (semester.id)}{@render semesterCard(semester)}{/each}
		</div>
		{#if archived.length}
			<section class="section">
				<div class="section-header"><h2>Archivés</h2><span class="meta">{archived.length}</span></div>
				<div class="grid">
					{#each archived as semester (semester.id)}{@render semesterCard(semester)}{/each}
				</div>
			</section>
		{/if}
	{/if}
</main>

{#if createOpen}
	<Sheet bind:open={createOpen} title="Nouveau quadrimestre" subtitle="Il deviendra le quadrimestre affiché.">
		<SemesterForm action="?/createSemester" submitLabel="Créer" onDone={() => (createOpen = false)} />
	</Sheet>
{/if}

{#if editOpen && editing}
	{#key editing.id}
		<Sheet bind:open={editOpen} title={`Modifier ${editing.name}`}>
			<SemesterForm semester={editing} action="?/updateSemester" submitLabel="Enregistrer" onDone={() => (editOpen = false)} />
		</Sheet>
	{/key}
{/if}

<style>
	.title-row { display: flex; justify-content: space-between; align-items: end; gap: 16px; }
	.title-row .subtitle { margin-top: 4px; }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }
	.semester { display: grid; gap: 10px; padding: 18px; }
	.semester.active { border-color: color-mix(in srgb, var(--accent) 40%, transparent); box-shadow: 0 0 0 3px var(--accent-soft), var(--shadow-s); }
	.top { display: flex; justify-content: space-between; align-items: start; gap: 12px; }
	.copy { display: grid; gap: 2px; min-width: 0; }
	.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; }
	.actions form { margin: 0; }
	.actions :global(.danger-text) { color: var(--danger); }
	.empty { text-align: center; color: var(--text-secondary); }
</style>
