<script lang="ts">
	import { daysBetween, formatShortDate, formatLongDate } from '$lib/format';
	import type { Semester } from '$lib/types';

	type Marker = { date: string; label: string; estimated?: boolean };
	let { semester, today, exams = [] }: { semester: Semester; today: string; exams?: Marker[] } = $props();

	const addDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
	const span = $derived(Math.max(1, daysBetween(semester.startDate, addDay(semester.endDate))));
	const at = (date: string) => Math.max(0, Math.min(100, (daysBetween(semester.startDate, date) / span) * 100));

	const segments = $derived.by(() => {
		const list: { kind: string; label: string; from: string; to: string }[] = [];
		const pre = semester.preBlocusStartDate && semester.preBlocusEndDate ? { from: semester.preBlocusStartDate, to: addDay(semester.preBlocusEndDate) } : null;
		if (pre) {
			list.push({ kind: 'courses', label: 'Cours', from: semester.startDate, to: pre.from });
			list.push({ kind: 'pre', label: 'Pré-blocus', from: pre.from, to: pre.to });
			list.push({ kind: 'courses', label: 'Cours', from: pre.to, to: semester.breakDate });
		} else {
			list.push({ kind: 'courses', label: 'Cours', from: semester.startDate, to: semester.breakDate });
		}
		list.push({ kind: 'blocus', label: 'Blocus', from: semester.breakDate, to: semester.examStartDate });
		list.push({ kind: 'exams', label: 'Examens', from: semester.examStartDate, to: addDay(semester.endDate) });
		return list.filter((segment) => segment.from < segment.to);
	});
	const todayPos = $derived(today >= semester.startDate && today <= semester.endDate ? at(today) : null);
	const legend = $derived([
		{ kind: 'courses', label: 'Cours', date: semester.startDate },
		...(semester.preBlocusStartDate ? [{ kind: 'pre', label: 'Pré-blocus', date: semester.preBlocusStartDate }] : []),
		{ kind: 'blocus', label: 'Blocus', date: semester.breakDate },
		{ kind: 'exams', label: 'Examens', date: semester.examStartDate }
	]);
</script>

<figure class="timeline" aria-label={`Frise du quadrimestre, du ${formatLongDate(semester.startDate)} au ${formatLongDate(semester.endDate)}`}>
	<div class="track">
		{#each segments as segment, index (index)}
			<span class={`segment ${segment.kind}`} style={`left: ${at(segment.from)}%; width: ${at(segment.to) - at(segment.from)}%`} title={`${segment.label} · ${formatShortDate(segment.from)}`}></span>
		{/each}
		{#each exams as exam, index (index)}
			<span class="exam" class:estimated={exam.estimated} style={`left: ${at(exam.date)}%`} title={`${exam.label} · ${formatShortDate(exam.date)}`}></span>
		{/each}
		{#if todayPos !== null}
			<span class="today" style={`left: ${todayPos}%`}><span class="today-label">Aujourd’hui</span></span>
		{/if}
	</div>
	<figcaption class="legend">
		{#each legend as item (item.kind)}
			<span><i class={`swatch ${item.kind}`} aria-hidden="true"></i>{item.label} <time class="numeric">{formatShortDate(item.date)}</time></span>
		{/each}
		<span class="end">Fin <time class="numeric">{formatShortDate(semester.endDate)}</time></span>
	</figcaption>
</figure>

<style>
	.timeline { margin: 0; }
	.track { position: relative; height: 10px; margin: 30px 0 14px; border-radius: 999px; background: var(--fill); }
	.segment { position: absolute; top: 0; height: 100%; border-radius: 999px; }
	.segment + .segment { box-shadow: -2px 0 0 var(--surface); }
	.courses, .swatch.courses { background: color-mix(in srgb, var(--accent-action) 42%, var(--fill)); }
	.pre, .swatch.pre { background: color-mix(in srgb, var(--ring-notes) 60%, var(--fill)); }
	.blocus, .swatch.blocus { background: color-mix(in srgb, var(--ring-study) 70%, var(--fill)); }
	.exams, .swatch.exams { background: var(--accent-action); }
	.exam { position: absolute; top: 50%; width: 12px; height: 12px; border: 2px solid var(--surface); border-radius: 50%; background: var(--text); transform: translate(-50%, -50%); }
	.exam.estimated { background: var(--surface); border-color: var(--text-tertiary); }
	.today { position: absolute; top: -8px; bottom: -8px; width: 2px; border-radius: 2px; background: var(--text); transform: translateX(-1px); }
	.today-label { position: absolute; bottom: calc(100% + 4px); left: 50%; padding: 2px 8px; border-radius: 999px; color: var(--bg); background: var(--text); font-size: 11px; font-weight: 650; white-space: nowrap; transform: translateX(-50%); }
	.legend { display: flex; flex-wrap: wrap; gap: 6px 16px; color: var(--text-secondary); font-size: var(--text-caption); }
	.legend span { display: inline-flex; align-items: center; gap: 6px; }
	.legend time { color: var(--text); font-weight: 600; }
	.swatch { display: inline-block; width: 10px; height: 10px; border-radius: 3px; }
	.end { margin-left: auto; }
</style>
