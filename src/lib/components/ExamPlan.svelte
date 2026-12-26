<script lang="ts">
	import { formatDayMonth, formatNumber, formatTime, formatWeekday, planStatusLabels, planStatusTone, plural, relativeDays } from '$lib/format';
	import type { CoursePlan } from '$lib/types';

	let { plan, examTime, onPrecise }: { plan: CoursePlan; examTime: string | null; onPrecise?: () => void } = $props();

	const revision = $derived(plan.revisionDays ? `${plural(plan.revisionDays, 'jour')} de révision` : null);
	const margin = $derived(plan.marginDays === null ? null : plan.marginDays > 0 ? `${plural(plan.marginDays, 'jour')} de marge` : 'juste à temps');
	// The estimated date is reached: it can no longer stand in for the exam date.
	const undated = $derived(plan.examDateIsEstimated && plan.daysLeft <= 0 && plan.status !== 'past');
</script>

<div class="exam-plan">
	<div class="when">
		<div>
			<p class="label">Examen</p>
			<p class="date">{#if undated}Date à fixer{:else}{formatWeekday(plan.examDate)}{#if examTime && !plan.examDateIsEstimated}, {formatTime(examTime)}{/if}{/if}</p>
			{#if plan.examDateIsEstimated}
				<p class="estimated">{undated ? 'La session a commencé.' : 'Date estimée au début de la session.'}{#if onPrecise}{' '}<button type="button" class="link" onclick={onPrecise}>Préciser</button>{/if}</p>
			{/if}
		</div>
		{#if !undated}
			<p class="days">
				{#if plan.daysLeft > 0}<strong class="numeric">{plan.daysLeft}</strong><span>{plan.daysLeft > 1 ? 'jours' : 'jour'}</span>{:else}<span class="today">{relativeDays(plan.daysLeft)}</span>{/if}
			</p>
		{/if}
	</div>

	<dl class="stats">
		{#if plan.percentPerDay !== null}
			<div><dt>Par jour</dt><dd class="numeric">{formatNumber(plan.percentPerDay)} %</dd></div>
			<div><dt>Soit environ</dt><dd class="numeric">{formatNumber(plan.chaptersPerDay ?? 0)} chap.</dd></div>
		{/if}
		<div><dt>À étudier</dt><dd class="numeric">{plan.remaining}<small> / {plan.total}</small></dd></div>
	</dl>

	<div class="status">
		<span class={`pill ${planStatusTone[plan.status]}`}>{planStatusLabels[plan.status]}</span>
		<p>
			{#if (plan.status === 'ahead' || plan.status === 'on_track') && plan.projectedFinish}À ton rythme actuel, fini le {formatDayMonth(plan.projectedFinish)}, {margin}{#if revision}, puis {revision}{/if}.
			{:else if (plan.status === 'behind' || plan.status === 'watch') && plan.projectedFinish}À ton rythme actuel, fini vers le {formatDayMonth(plan.projectedFinish)} : trop tard pour {revision ? `garder ${revision}` : 'l’examen'}.{#if plan.status === 'watch'}{' '}{plan.examDateIsEstimated ? 'La date reste à confirmer.' : 'Le blocus ira sans doute plus vite.'}{/if}
			{:else if plan.status === 'measuring'}Encore quelques jours de cette période et Folio pourra te situer.
			{:else if plan.status === 'no_pace'}Termine un chapitre pour mesurer ton rythme.
			{:else if plan.status === 'undated'}Fixe la date de l’examen pour calculer ton rythme.
			{:else if plan.status === 'done'}Toute la matière est étudiée.{/if}
		</p>
	</div>
	{#if plan.planIncomplete || plan.notesBacklog > 0 || (plan.revisionTime && plan.remaining > 0)}
		<ul class="notes">
			{#if plan.revisionTime && plan.remaining > 0}<li>Tu es dans les jours prévus pour réviser ce cours.</li>{/if}
			{#if plan.planIncomplete}<li>Calculé sur {plural(plan.total, 'chapitre')} prévus, dont certains pas encore ajoutés.</li>{/if}
			{#if plan.notesBacklog > 0}<li class="warn">{plural(plan.notesBacklog, 'chapitre vu', 'chapitres vus')} sans notes prêtes.</li>{/if}
		</ul>
	{/if}
</div>

<style>
	.exam-plan { display: grid; gap: 16px; }
	.when { display: flex; justify-content: space-between; align-items: start; gap: 16px; }
	.label { color: var(--text-secondary); font-size: var(--text-footnote); }
	.date { font-size: var(--text-headline); font-weight: 620; }
	.date::first-letter { text-transform: uppercase; }
	.estimated { margin-top: 2px; color: var(--text-tertiary); font-size: var(--text-footnote); }
	.days { display: grid; justify-items: end; flex: 0 0 auto; line-height: 1; }
	.days strong { font-family: var(--font-rounded); font-size: 34px; font-weight: 700; letter-spacing: -.03em; }
	.days span { margin-top: 4px; color: var(--text-secondary); font-size: var(--text-caption); }
	.days .today { color: var(--accent); font-size: var(--text-body); font-weight: 650; }
	.stats { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; margin: 0; padding: 12px 0; border-top: 1px solid var(--separator); border-bottom: 1px solid var(--separator); }
	.stats div { display: grid; gap: 2px; padding: 0 12px; }
	.stats div:first-child { padding-left: 0; }
	.stats div + div { border-left: 1px solid var(--separator); }
	dt { color: var(--text-secondary); font-size: var(--text-caption); }
	dd { margin: 0; font-family: var(--font-rounded); font-size: 20px; font-weight: 680; letter-spacing: -.02em; white-space: nowrap; }
	dd small { color: var(--text-tertiary); font-size: 14px; font-weight: 600; }
	.status { display: flex; align-items: baseline; gap: 10px; }
	.status .pill { flex: 0 0 auto; }
	.status p { color: var(--text-secondary); font-size: var(--text-footnote); }
	.notes { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; color: var(--text-secondary); font-size: var(--text-footnote); }
	.notes .warn { color: var(--warning); }
	@media (max-width: 720px) {
		.status { flex-direction: column; gap: 6px; }
		dd { font-size: 18px; }
		.stats div { padding: 0 10px; }
	}
</style>
