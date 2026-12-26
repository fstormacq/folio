<script lang="ts">
	import { enhance } from '$app/forms';
	import ProgressRings from '$lib/components/ProgressRings.svelte';
	import ChapterRow from '$lib/components/ChapterRow.svelte';
	import ChapterSheet from '$lib/components/ChapterSheet.svelte';
	import ChapterWeights, { weightCaption } from '$lib/components/ChapterWeights.svelte';
	import ExamPlan from '$lib/components/ExamPlan.svelte';
	import AiWriting from '$lib/components/AiWriting.svelte';
	import AiText from '$lib/components/AiText.svelte';
	import StudyChart from '$lib/components/StudyChart.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import CourseForm from '$lib/components/CourseForm.svelte';
	import ConfirmButton from '$lib/components/ConfirmButton.svelte';
	import { submit } from '$lib/client/forms';
	import { plural, splitPreview } from '$lib/format';
	import { parseChapterLine } from '$lib/chapter-weight';
	import { insightText } from '$lib/client/insight.svelte';
	import { coursePhrases } from '$lib/client/writing-phrases';
	import type { CourseInsight } from '$lib/types';

	let { data } = $props();

	const course = $derived(data.course);
	const chapters = $derived(data.chapters);
	const aiCourse = insightText<CourseInsight>(() => data.aiCourse, () => `/cours/${course.id}/analyse`);

	let openChapterId = $state<string | null>(null);
	let chapterSheetOpen = $state(false);
	const openChapter = $derived(chapters.find((chapter) => chapter.id === openChapterId) ?? null);
	$effect(() => { if (openChapterId && !openChapter) chapterSheetOpen = false; });

	let editOpen = $state(false);
	let weightsOpen = $state(false);
	let selecting = $state(false);
	let selected = $state<string[]>([]);
	const selectedIds = $derived(selected.filter((id) => chapters.some((chapter) => chapter.id === id)));

	let newTitle = $state('');
	let titleInput: HTMLInputElement | undefined = $state();
	let pasted = $state<string[]>([]);
	let pasteOpen = $state(false);

	function openSheet(id: string) {
		openChapterId = id;
		chapterSheetOpen = true;
	}

	function toggle(id: string) {
		selected = selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id];
	}

	function stopSelecting() {
		selecting = false;
		selected = [];
	}

	function onPaste(event: ClipboardEvent) {
		const text = event.clipboardData?.getData('text') ?? '';
		const lines = splitPreview(text);
		if (lines.length < 2) return;
		event.preventDefault();
		pasted = lines.slice(0, 100);
		pasteOpen = true;
	}

	const completions = $derived(chapters.flatMap((chapter) => chapter.studyCompletedOn ? [{ date: chapter.studyCompletedOn, weight: data.weights[chapter.id] ?? 1 }] : []));
</script>

<svelte:head><title>{course.name} · Folio</title></svelte:head>

<main class="page">
	<nav class="navbar" aria-label="Navigation du cours">
		<a class="back" href="/">
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>Aujourd’hui
		</a>
		<button class="link edit" type="button" onclick={() => (editOpen = true)}>Modifier</button>
	</nav>

	<header class="course-header">
		<div class="heading">
			<h1>{course.name}</h1>
			<p class="meta">
				{#if course.universityCode}<span class="pill accent">{course.universityCode}</span>{/if}
				{#if course.credits !== null}<span>{course.credits} crédits</span>{/if}
				<span>{data.courseSemester.name}</span>
			</p>
			{#if course.description}<p class="description">{course.description}</p>{/if}
		</div>
	</header>

	<section class="overview">
		<div class="card card-pad rings-card">
			<ProgressRings progress={course.progress} size={112} legend label={`Progression de ${course.name}`} />
		</div>
		<div class="card card-pad">
			{#if course.plan.status === 'empty'}
				<p class="footnote">Examen</p>
				<p class="empty-plan">Ajoute des chapitres pour que Folio calcule ton rythme jusqu’à l’examen.</p>
				<button class="link" type="button" onclick={() => (editOpen = true)}>{course.examDate ? 'Modifier la date d’examen' : 'Fixer la date d’examen'}</button>
			{:else}
				<ExamPlan plan={course.plan} examTime={course.examTime} onPrecise={() => (editOpen = true)} />
			{/if}
		</div>
	</section>

	{#if aiCourse.pending || aiCourse.value}
		<section class="section" aria-labelledby="analysis-title" aria-busy={aiCourse.pending}>
			<div class="section-header"><h2 id="analysis-title">Analyse</h2><span class="meta"><span aria-hidden="true">✦</span> IA locale</span></div>
			<div class="card card-pad analysis">
				{#if aiCourse.value}
					<p class="summary"><AiText text={aiCourse.value.summary} animate={aiCourse.live} /></p>
					<div class="next">
						<span class="next-label" class:fade={aiCourse.live}>Prochaine étape</span>
						<p><AiText text={aiCourse.value.nextStep} animate={aiCourse.live} /></p>
					</div>
					{#if aiCourse.value.aside}
						<p class="aside" class:fade={aiCourse.live}><span aria-hidden="true">✦</span> {aiCourse.value.aside}</p>
					{/if}
				{:else}
					<div class="writing"><AiWriting label="Rédaction de l’analyse…" lines={3} phrases={coursePhrases} /></div>
				{/if}
			</div>
		</section>
	{/if}

	{#if course.plan.total > 0 && course.plan.daysLeft > 0}
		<section class="section">
			<div class="section-header"><h2>Étude</h2><span class="meta">Réel et rythme à tenir</span></div>
			<div class="card card-pad">
				<StudyChart {completions} total={course.progress.study.totalWeight} start={data.courseSemester.startDate} examDate={course.plan.examDate} today={data.today} />
			</div>
		</section>
	{/if}

	<section class="section" aria-labelledby="chapters-title">
		<div class="section-header">
			<h2 id="chapters-title">Chapitres</h2>
			<div class="header-actions">
				<span class="meta">{plural(chapters.length, 'chapitre')}{#if course.expectedChapterCount && course.expectedChapterCount > chapters.length} sur {course.expectedChapterCount} prévus{/if}</span>
				{#if chapters.length > 0}
					{#if !selecting}<button class="link" type="button" onclick={() => (weightsOpen = true)}>Pages et effort</button>{/if}
					<button class="link" type="button" onclick={() => (selecting ? stopSelecting() : (selecting = true))}>{selecting ? 'Terminé' : 'Sélectionner'}</button>
				{/if}
			</div>
		</div>

		{#if chapters.length > 0}
			<div class="group chapter-list">
				{#each chapters as chapter, index (chapter.id)}
					<ChapterRow {chapter} {index} count={chapters.length} {selecting} selected={selected.includes(chapter.id)} onOpen={() => openSheet(chapter.id)} onToggle={() => toggle(chapter.id)} />
				{/each}
			</div>
			{#if !selecting}<p class="caption tip">Touche une pastille pour avancer : à faire → en cours → terminé. Touche le titre pour les dates.</p>{/if}
		{:else}
			<div class="card card-pad empty">
				<p><strong>Aucun chapitre pour l’instant.</strong></p>
				<p class="footnote">Astuce : colle la table des matières du syllabus dans le champ ci-dessous, Folio crée un chapitre par ligne.</p>
			</div>
		{/if}

		{#if !selecting}
			<form method="POST" action="?/createChapter" class="quick-add" use:enhance={submit({ announce: false, onSuccess: () => { newTitle = ''; titleInput?.focus(); } })}>
				<input type="hidden" name="courseId" value={course.id} />
				<span class="plus" aria-hidden="true">＋</span>
				<label class="sr-only" for="new-chapter">Nouveau chapitre</label>
				<input id="new-chapter" bind:this={titleInput} bind:value={newTitle} name="title" maxlength="200" placeholder="Nouveau chapitre — ou colle une liste" autocomplete="off" onpaste={onPaste} required />
				<button class="btn small" type="submit" disabled={!newTitle.trim()}>Ajouter</button>
			</form>
		{/if}
	</section>
</main>

{#if selecting && selectedIds.length > 0}
	<div class="selection-bar" role="toolbar" aria-label="Actions sur la sélection">
		<span class="count numeric">{selectedIds.length}</span>
		{#each [['seen', 'Vus'], ['notes', 'Notes prêtes'], ['study', 'Étudiés'], ['all', 'Tout terminé']] as [target, label] (target)}
			<form method="POST" action="?/bulkCompleteChapters" use:enhance={submit({ onSuccess: stopSelecting })}>
				{#each selectedIds as id (id)}<input type="hidden" name="chapterIds" value={id} />{/each}
				<input type="hidden" name="target" value={target} />
				<button class="btn small secondary" type="submit">{label}</button>
			</form>
		{/each}
		<ConfirmButton action="?/deleteChapters" fields={{ chapterIds: selectedIds }} title={`Supprimer ${plural(selectedIds.length, 'chapitre')} ?`} message="Les chapitres sélectionnés et leur progression seront définitivement supprimés." confirmLabel="Supprimer" buttonClass="icon-btn danger-icon">
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3" /></svg>
			<span class="sr-only">Supprimer la sélection</span>
		</ConfirmButton>
	</div>
{/if}

{#if openChapter}
	{#key openChapter.id}
		<ChapterSheet chapter={openChapter} bind:open={chapterSheetOpen} today={data.today} />
	{/key}
{/if}

{#if editOpen}
	<Sheet bind:open={editOpen} title="Modifier le cours">
		<CourseForm {course} action="?/updateCourse" submitLabel="Enregistrer" minExamDate={data.courseSemester.startDate} fallbackExamDate={data.courseSemester.examStartDate} onDone={() => (editOpen = false)} />
		<div class="danger-zone">
			<ConfirmButton action="?/deleteCourse" fields={{ courseId: course.id }} title="Supprimer ce cours ?" message={`« ${course.name} » et ses ${plural(chapters.length, 'chapitre')} seront définitivement supprimés.`} confirmLabel="Supprimer le cours" label="Supprimer le cours" />
		</div>
	</Sheet>
{/if}

{#if weightsOpen}
	<Sheet bind:open={weightsOpen} title="Pages et effort">
		<ChapterWeights {chapters} onDone={() => (weightsOpen = false)} />
	</Sheet>
{/if}

<Sheet bind:open={pasteOpen} title={`Ajouter ${plural(pasted.length, 'chapitre')} ?`} subtitle="Un chapitre par ligne. Ajoute « | 200 » pour les pages, « | 200 | 1,5 » avec l’effort.">
	<ol class="paste-preview">
		{#each pasted as line, index (index)}
			{@const parsed = parseChapterLine(line)}
			<li>{parsed.title}{#if parsed.pages !== null} <span class="caption numeric">{weightCaption(parsed)}</span>{/if}</li>
		{/each}
	</ol>
	<form method="POST" action="?/createChapters" use:enhance={submit({ onSuccess: () => { pasteOpen = false; pasted = []; newTitle = ''; } })} class="form-actions">
		<input type="hidden" name="courseId" value={course.id} />
		<input type="hidden" name="titles" value={pasted.join('\n')} />
		<button class="btn secondary" type="button" onclick={() => (pasteOpen = false)}>Annuler</button>
		<button class="btn" type="submit">Ajouter les {pasted.length}</button>
	</form>
</Sheet>

<style>
	.navbar { display: flex; justify-content: space-between; align-items: center; min-height: 40px; margin: -6px 0 6px; }
	.back { display: inline-flex; align-items: center; gap: 2px; min-height: 40px; margin-left: -6px; color: var(--accent); font-weight: 520; text-decoration: none; }
	.back:hover { opacity: .7; }
	.edit { font-weight: 560; }
	.back svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
	.course-header { margin-bottom: 20px; }
	.heading { display: grid; gap: 8px; min-width: 0; }
	.heading h1 { overflow-wrap: anywhere; }
	.meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; color: var(--text-secondary); font-size: var(--text-footnote); }
	.description { max-width: 70ch; color: var(--text-secondary); white-space: pre-wrap; }
	.overview { display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 7fr); gap: 12px; }
	.rings-card { display: grid; place-items: center; }
	.empty-plan { margin: 4px 0 10px; color: var(--text-secondary); }
	.header-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 4px 12px; }
	.tip { margin: 8px 4px 0; }
	.empty { display: grid; gap: 4px; text-align: center; }
	.quick-add { display: flex; align-items: center; gap: 8px; margin-top: 12px; padding: 4px 5px 4px 14px; border: 1px solid var(--material-border); border-radius: 12px; background: var(--surface); box-shadow: var(--shadow-s); }
	.quick-add:focus-within { border-style: solid; border-color: var(--focus); }
	.quick-add .plus { color: var(--accent); font-size: 17px; }
	.quick-add input { flex: 1; height: 38px; padding: 0 4px; border: 0; background: transparent; box-shadow: none; }
	.selection-bar { position: fixed; z-index: 45; left: 50%; bottom: calc(20px + env(safe-area-inset-bottom)); display: flex; align-items: center; gap: 6px; max-width: calc(100vw - 16px); padding: 6px; border: 1px solid var(--material-border); border-radius: 999px; background: var(--material); box-shadow: var(--shadow-l); backdrop-filter: saturate(180%) blur(20px); -webkit-backdrop-filter: saturate(180%) blur(20px); transform: translateX(-50%); overflow-x: auto; animation: rise var(--duration) var(--ease-spring); }
	.selection-bar form { margin: 0; }
	.selection-bar .count { display: grid; min-width: 32px; height: 32px; place-items: center; padding: 0 8px; border-radius: 999px; color: var(--accent-on); background: var(--accent-action); font-size: 13px; font-weight: 700; }
	.selection-bar :global(.danger-icon) { color: var(--danger); }
	.selection-bar :global(.danger-icon svg) { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
	/* Wide screens: analysis and next step side by side, so short lines don't leave the card half empty.
	   Hierarchy through position, weight and a hairline separator: no nested surface, no decorative accent. */
	.analysis { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); align-items: start; gap: 12px 0; }
	.analysis .writing { grid-column: 1 / -1; }
	.summary { max-width: 70ch; padding-right: 24px; line-height: 1.5; }
	.next { display: grid; gap: 4px; padding-left: 24px; border-left: 1px solid var(--separator); }
	.next-label { color: var(--text-secondary); font-size: var(--text-footnote); font-weight: 600; }
	.next p { line-height: 1.45; }
	.next-label.fade { animation: label-in var(--duration-slow) var(--ease-out) both; }
	/* The model's own wink: last, quiet, after the reveal of the analysis. */
	.aside { grid-column: 1 / -1; display: flex; gap: 6px; margin-top: 4px; padding-top: 12px; border-top: 1px solid var(--separator); color: var(--text-secondary); font-size: var(--text-footnote); }
	.aside span { color: var(--accent); }
	.aside.fade { animation: label-in var(--duration-slow) var(--ease-out) 1.2s both; }
	@keyframes label-in { from { opacity: 0; } }
	@media (prefers-reduced-motion: reduce) { .next-label.fade, .aside.fade { animation: none; } }
	.danger-zone { margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--separator); }
	.paste-preview { display: grid; gap: 4px; max-height: 46dvh; margin: 0; padding: 12px 12px 12px 36px; overflow-y: auto; border-radius: var(--radius-m); background: var(--surface-secondary); }
	@media (max-width: 860px) {
		.overview { grid-template-columns: minmax(0, 1fr); }
		.analysis { grid-template-columns: minmax(0, 1fr); }
		.summary { padding-right: 0; }
		.next { padding: 12px 0 0; border-top: 1px solid var(--separator); border-left: 0; }
	}
	@media (max-width: 720px) {
		.selection-bar { bottom: calc(76px + env(safe-area-inset-bottom)); }
		.course-header { margin-bottom: 18px; }
	}
</style>
