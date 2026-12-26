<script lang="ts">
	import { enhance } from '$app/forms';
	import AiWriting from './AiWriting.svelte';
	import { submit } from '$lib/client/forms';
	import type { DayPlan } from '$lib/types';

	let { plan, choosing }: { plan: DayPlan; choosing: boolean } = $props();

	const checkable = $derived(plan.tasks.filter((task) => task.done !== null));
	const finished = $derived(checkable.length > 0 && checkable.every((task) => task.done));
</script>

<section class="section" aria-labelledby="day-title" aria-busy={choosing}>
	<div class="section-header">
		<h2 id="day-title">Que faire aujourd’hui</h2>
		<form method="POST" action="?/refreshDay" use:enhance={submit({ announce: false })}>
			<button class="link" type="submit" disabled={choosing}>Recalculer</button>
		</form>
	</div>
	{#if plan.tasks.length}
		<ol class="group">
			{#each plan.tasks as task, index (`${task.kind}-${task.chapterId ?? task.courseId}`)}
				<li>
					<a class="task" class:done={task.done} href={`/cours/${task.courseId}${task.chapterId ? `#chapter-${task.chapterId}` : ''}`}>
						<span class="mark numeric" aria-hidden="true">
							{#if task.done}<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" /></svg>{:else}{index + 1}{/if}
						</span>
						<span class="copy">
							<strong>{task.label}{#if task.done}<span class="sr-only"> (fait)</span>{/if}</strong>
							<span class="caption">{task.kind === 'revise' ? '' : task.courseName}{task.detail ? ` · ${task.detail}` : ''}</span>
							<span class="reason">{task.reason}</span>
						</span>
						<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
					</a>
				</li>
			{/each}
		</ol>
	{/if}
	<div class="foot footnote" role="status">
		{#if choosing}<AiWriting label="L’IA vérifie l’ordre des tâches…" />
		{:else if finished}Tout est fait. Repose-toi, ou recalcule pour continuer.
		{:else if !plan.tasks.length}Rien de prévu pour l’instant.
		{:else if plan.byModel}<span aria-hidden="true">✦</span> Tâches choisies par l’IA locale{/if}
	</div>
</section>

<style>
	form { margin: 0; }
	ol { margin: 0; padding: 0; list-style: none; }
	.task { display: grid; grid-template-columns: 28px minmax(0, 1fr) 16px; align-items: center; gap: 14px; padding: 12px 14px 12px 18px; text-decoration: none; transition: background var(--duration-fast) ease; }
	.task:hover { background: var(--surface-secondary); }
	li + li .task { border-top: 1px solid var(--separator); }
	.mark { display: grid; width: 28px; height: 28px; place-items: center; border-radius: 50%; color: var(--accent); background: var(--accent-soft); font-size: 13px; font-weight: 700; }
	.done .mark { color: var(--success); background: var(--success-soft); }
	.mark svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
	.copy { display: grid; gap: 2px; min-width: 0; }
	.copy strong { font-weight: 600; overflow-wrap: anywhere; }
	.done strong { color: var(--text-secondary); text-decoration: line-through; }
	.reason { color: var(--text-secondary); font-size: var(--text-footnote); line-height: 1.45; }
	.done .reason { display: none; }
	.chevron { width: 16px; height: 16px; fill: none; stroke: var(--text-tertiary); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
	.foot { margin: 8px 6px 0; color: var(--text-secondary); }
	.foot:empty { display: none; }
</style>
