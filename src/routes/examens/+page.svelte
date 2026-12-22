<script lang="ts">
	import { enhance } from '$app/forms';
	import { submit } from '$lib/client/forms';
	import { formatNumber, formatTime, plural, relativeDays } from '$lib/format';
	import AiWriting from '$lib/components/AiWriting.svelte';
	import AiText from '$lib/components/AiText.svelte';
	import { insightText } from '$lib/client/insight.svelte';
	import { sessionPhrases } from '$lib/client/writing-phrases';
	import type { SessionInsight } from '$lib/types';

	let { data } = $props();

	const session = $derived(data.session);
	const aiSession = insightText<SessionInsight>(() => data.aiSession, () => '/examens/message');
	const ai = $derived(aiSession.value);
	type Exam = NonNullable<typeof session>['exams'][number];

	const dayFormat = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', timeZone: 'UTC' });
	const monthFormat = new Intl.DateTimeFormat('fr-BE', { month: 'short', timeZone: 'UTC' });
	const weekdayFormat = new Intl.DateTimeFormat('fr-BE', { weekday: 'short', timeZone: 'UTC' });
	const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
	const grade = (value: number) => formatNumber(value).replace('.', ',');
	const creditText = (value: number) => plural(Number.isInteger(value) ? value : Number(value.toFixed(1)), 'crédit');

	const studied = $derived(data.totals?.study);
	const examCount = $derived(session ? session.exams.length + session.unscheduled.length : 0);
	const takenCount = $derived(session?.past.length ?? 0);
	const creditShare = $derived.by(() => {
		const c = session?.credits;
		if (!c || c.total === 0) return null;
		return { acquired: (c.acquired / c.total) * 100, failed: (c.failed / c.total) * 100 };
	});

	function upcomingDetail(exam: Exam) {
		const parts = [];
		if (exam.examTime) parts.push(formatTime(exam.examTime));
		parts.push(exam.studyPercent === null ? 'aucun chapitre' : `${Math.round(exam.studyPercent)} % étudié`);
		if (exam.chaptersRemaining > 0 && exam.state !== 'today') parts.push(`${plural(exam.chaptersRemaining, 'chapitre')} à revoir`);
		return parts.join(', ');
	}

	let editing = $state<string | null>(null);
	const icons = {
		celebrate: 'M12 3l2.1 5.3L20 9l-4.4 3.8L17 18.5 12 15.6 7 18.5l1.4-5.7L4 9l5.9-.7z',
		focus: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-4a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
		steady: 'M4 15l5-5 4 4 7-7M14 7h6v6',
		support: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'
	} as const;
</script>

<svelte:head><title>Examens · Folio</title></svelte:head>

{#snippet dateBlock(exam: Exam)}
	{#if exam.examDate}
		<span class="date-block" class:today={exam.state === 'today'} aria-hidden="true">
			<span class="weekday">{weekdayFormat.format(asDate(exam.examDate)).replace('.', '')}</span>
			<span class="day numeric">{dayFormat.format(asDate(exam.examDate))}</span>
			<span class="month">{monthFormat.format(asDate(exam.examDate)).replace('.', '')}</span>
		</span>
	{:else}
		<span class="date-block empty" aria-hidden="true"><span class="day">?</span></span>
	{/if}
{/snippet}

<main class="page narrow">
	<header class="page-title">
		<h1>Examens</h1>
		{#if data.activeSemester}<p class="subtitle">{data.activeSemester.name}{examCount ? `, ${plural(examCount, 'examen')}` : ''}</p>{/if}
	</header>

	{#if !session}
		<div class="card card-pad empty">
			<p>Choisis ou crée un quadrimestre pour suivre ta session d’examens.</p>
			<a class="btn" href="/quadrimestres">Voir les quadrimestres</a>
		</div>
	{:else}
		<section class={`card hero tone-${session.message.tone}`} aria-live="polite" aria-busy={aiSession.pending}>
			<span class="hero-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d={icons[session.message.tone]} /></svg></span>
			<div class="hero-copy">
				<h2>{#if ai}<AiText text={ai.title} animate={aiSession.live} />{:else}{session.message.title}{/if}</h2>
				<p>{#if ai}<AiText text={ai.body} animate={aiSession.live} />{:else}{session.message.body}{/if}</p>
				{#if ai}
					<span class="ai-badge"><span aria-hidden="true">✦</span> Écrit par l’IA locale</span>
				{:else if aiSession.pending}
					<span class="ai-badge" aria-hidden="true"><AiWriting label="Folio personnalise ce message…" phrases={sessionPhrases} /></span>
				{/if}
			</div>
		</section>

		<dl class="stats">
			<div class="stat credits">
				<dt>Crédits validés</dt>
				<dd class="numeric">{formatNumber(session.credits.acquired)}<small> / {formatNumber(session.credits.total)}</small></dd>
				{#if creditShare}
					<span class="meter" role="img" aria-label={`${creditText(session.credits.acquired)} validés sur ${formatNumber(session.credits.total)}${session.credits.failed ? `, ${creditText(session.credits.failed)} à repasser` : ''}`}>
						<span class="acquired" style={`width: ${creditShare.acquired}%`}></span>
						<span class="failed" style={`width: ${creditShare.failed}%`}></span>
					</span>
				{:else}
					<span class="caption">Ajoute les crédits de tes cours</span>
				{/if}
			</div>
			<div class="stat">
				<dt>Moyenne</dt>
				<dd class="numeric">{session.average === null ? '—' : grade(session.average)}<small>{session.average === null ? '' : ' / 20'}</small></dd>
				<span class="caption">{session.gradedCount ? `sur ${plural(session.gradedCount, 'note')}${session.credits.total ? ', pondérée' : ''}` : 'aucune note encore'}</span>
			</div>
			<div class="stat">
				<dt>Examens passés</dt>
				<dd class="numeric">{takenCount}<small> / {examCount}</small></dd>
				<span class="caption">{session.upcoming.length ? `encore ${session.upcoming.length} à venir` : 'aucun à venir'}</span>
			</div>
			<div class="stat">
				<dt>Matière étudiée</dt>
				<dd class="numeric">{studied?.percent ?? 0}<small> %</small></dd>
				<span class="caption">{studied ? `${studied.done} chapitres sur ${studied.total}` : ''}</span>
			</div>
		</dl>

		{#if session.upcoming.length}
			<section class="section" aria-labelledby="upcoming-title">
				<div class="section-header"><h2 id="upcoming-title">À venir</h2></div>
				<ul class="group list">
					{#each session.upcoming as exam (exam.id)}
						<li>
							<a class="row" href={`/cours/${exam.id}`}>
								{@render dateBlock(exam)}
								<span class="copy">
									<strong>{exam.name}</strong>
									<span class="detail">{upcomingDetail(exam)}</span>
									{#if ai?.exams[exam.id]}<span class="ai-line"><AiText text={ai.exams[exam.id]} animate={aiSession.live} /></span>{/if}
									{#if exam.revisionDays !== null && exam.state !== 'today'}
										<span class="window">{exam.revisionDays === 0 ? 'Aucun jour de révision juste avant' : `${plural(exam.revisionDays, 'jour')} de révision${exam.chaptersRemaining > 0 && exam.revisionDays > 0 ? `, soit ≈ ${formatNumber(exam.chaptersRemaining / exam.revisionDays)} chapitre par jour` : ''}`}</span>
									{/if}
								</span>
								<span class="countdown" class:now={exam.state === 'today'}>{exam.state === 'today' ? 'Aujourd’hui' : relativeDays(exam.daysLeft ?? 0)}</span>
							</a>
						</li>
					{/each}
				</ul>
				<p class="group-footer">Les jours de révision vont de l’examen précédent (ou d’aujourd’hui) à la veille de l’examen.</p>
			</section>
		{/if}

		{#if session.past.length}
			<section class="section" aria-labelledby="past-title">
				<div class="section-header"><h2 id="past-title">Passés</h2><span class="meta">Réussi à partir de 10/20</span></div>
				<ul class="group list">
					{#each session.past as exam (exam.id)}
						<li class="row past">
							{@render dateBlock(exam)}
							<span class="copy">
								<a class="name-link" href={`/cours/${exam.id}`}>{exam.name}</a>
								<span class="detail">{exam.credits === null ? 'crédits non renseignés' : creditText(exam.credits)}</span>
							</span>
							{#if exam.examGrade === null || editing === exam.id}
								<form method="POST" action="?/setExamGrade" class="grade-form" use:enhance={submit({ onSuccess: () => (editing = null) })}>
									<input type="hidden" name="courseId" value={exam.id} />
									<label class="sr-only" for={`grade-${exam.id}`}>Note de {exam.name} sur 20</label>
									<input id={`grade-${exam.id}`} name="grade" inputmode="decimal" autocomplete="off" placeholder="—" value={exam.examGrade === null ? '' : grade(exam.examGrade)} />
									<span class="out-of">/ 20</span>
									<button class="btn small" type="submit">OK</button>
								</form>
							{:else}
								<button type="button" class="result" onclick={() => (editing = exam.id)} aria-label={`Note de ${exam.name} : ${grade(exam.examGrade)} sur 20. Modifier`}>
									<span class="grade numeric" class:failed={exam.state === 'failed'}>{grade(exam.examGrade)}<small>/20</small></span>
									<span class={`pill ${exam.state === 'passed' ? 'success' : 'warning'}`}>{exam.state === 'passed' ? 'Réussi' : 'À repasser'}</span>
								</button>
							{/if}
						</li>
					{/each}
				</ul>
				{#if session.past.some((exam) => exam.examGrade === null)}<p class="group-footer">Ajoute ta note dès que tu la reçois : les crédits et la moyenne se mettent à jour.</p>{/if}
			</section>
		{/if}

		{#if session.unscheduled.length}
			<section class="section" aria-labelledby="unscheduled-title">
				<div class="section-header"><h2 id="unscheduled-title">Sans date</h2></div>
				<ul class="group list">
					{#each session.unscheduled as exam (exam.id)}
						<li>
							<a class="row" href={`/cours/${exam.id}`}>
								{@render dateBlock(exam)}
								<span class="copy"><strong>{exam.name}</strong><span class="detail">Fixe la date pour l’ajouter au calendrier de la session.</span></span>
								<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/if}
</main>

<style>
	.narrow { width: min(760px, calc(100% - 40px)); }
	.empty { display: grid; justify-items: start; gap: 12px; color: var(--text-secondary); }

	.hero { --tone: var(--accent); --tone-soft: var(--accent-soft); display: flex; align-items: start; gap: 16px; padding: 22px 22px 22px 20px; border-color: color-mix(in srgb, var(--tone) 18%, transparent); background: color-mix(in srgb, var(--tone-soft) 70%, var(--surface)); }
	.tone-celebrate { --tone: var(--success); --tone-soft: var(--success-soft); }
	.tone-support { --tone: var(--ring-notes); --tone-soft: color-mix(in srgb, var(--ring-notes) 14%, var(--surface)); }
	.tone-steady { --tone: var(--ring-study); --tone-soft: color-mix(in srgb, var(--ring-study) 12%, var(--surface)); }
	.hero-icon { display: grid; width: 40px; height: 40px; flex: 0 0 40px; place-items: center; border-radius: 12px; background: var(--tone); }
	.hero-icon svg { width: 22px; height: 22px; fill: none; stroke: #fff; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
	.tone-celebrate .hero-icon svg { fill: #fff; stroke: none; }
	.hero-copy { display: grid; gap: 4px; }
	.hero-copy h2 { font-size: 20px; }
	.hero-copy p { color: var(--text-secondary); max-width: 60ch; }
	/* Same box for the badge and the writing row, so nothing jumps when the text arrives. */
	.ai-badge { display: flex; align-items: center; gap: 4px; justify-self: start; min-height: 20px; margin-top: 4px; color: var(--tone); font-size: var(--text-caption); font-weight: 600; line-height: 20px; }
	.ai-line { color: var(--text); font-size: var(--text-footnote); line-height: 1.4; }

	.stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0; margin: 16px 0 0; padding: 16px 0; border-top: 1px solid var(--separator); border-bottom: 1px solid var(--separator); }
	.stat { display: grid; align-content: start; gap: 2px; padding: 0 16px; }
	.stat:first-child { padding-left: 2px; }
	.stat + .stat { border-left: 1px solid var(--separator); }
	dt { color: var(--text-secondary); font-size: var(--text-footnote); }
	dd { margin: 0; font-family: var(--font-rounded); font-size: 26px; font-weight: 700; letter-spacing: -.025em; line-height: 1.2; }
	dd small { color: var(--text-tertiary); font-size: 15px; font-weight: 600; }
	.meter { display: flex; height: 6px; margin-top: 6px; overflow: hidden; border-radius: 99px; background: var(--fill); }
	.meter .acquired { background: var(--success); transition: width var(--duration-slow) var(--ease-out); }
	.meter .failed { background: var(--warning); }

	.list { margin: 0; padding: 0; list-style: none; }
	.row { display: flex; align-items: center; gap: 14px; min-height: 72px; padding: 10px 16px 10px 12px; color: inherit; text-decoration: none; }
	a.row { transition: background var(--duration-fast) ease; }
	a.row:hover { background: var(--surface-secondary); }
	.date-block { display: grid; justify-items: center; width: 48px; flex: 0 0 48px; padding: 5px 0 6px; border-radius: 11px; background: var(--surface-secondary); line-height: 1.1; }
	.date-block .weekday, .date-block .month { color: var(--text-secondary); font-size: 10.5px; font-weight: 600; }
	.date-block .weekday { color: var(--danger); }
	.date-block .day { font-family: var(--font-rounded); font-size: 21px; font-weight: 700; letter-spacing: -.02em; }
	.date-block.today { color: #fff; background: var(--accent-action); }
	.date-block.today .weekday, .date-block.today .month { color: rgb(255 255 255 / 80%); }
	.date-block.empty { align-content: center; min-height: 52px; color: var(--text-tertiary); }
	.copy { display: grid; flex: 1; gap: 2px; min-width: 0; }
	.copy strong, .name-link { overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
	.name-link { color: inherit; text-decoration: none; }
	.name-link:hover { color: var(--accent); }
	.detail { color: var(--text-secondary); font-size: var(--text-footnote); }
	.window { color: var(--text-tertiary); font-size: var(--text-caption); }
	.countdown { flex: 0 0 auto; color: var(--text-secondary); font-size: var(--text-footnote); font-weight: 600; }
	.countdown.now { color: var(--accent); }
	.chevron { width: 15px; height: 15px; flex: 0 0 15px; fill: none; stroke: var(--text-tertiary); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }

	.grade-form { display: flex; align-items: center; gap: 6px; margin: 0; }
	.grade-form input { width: 64px; height: 32px; padding: 0 8px; font-family: var(--font-rounded); font-size: 16px; font-weight: 650; text-align: right; }
	.out-of { color: var(--text-tertiary); font-size: var(--text-footnote); }
	.result { display: flex; align-items: center; gap: 10px; padding: 4px 6px; border: 0; border-radius: 9px; color: inherit; background: transparent; }
	.result:hover { background: var(--fill); }
	.grade { font-family: var(--font-rounded); font-size: 20px; font-weight: 700; letter-spacing: -.02em; }
	.grade.failed { color: var(--warning); }
	.grade small { color: var(--text-tertiary); font-size: 13px; font-weight: 600; }
	.group-footer { margin: 8px 14px 0; color: var(--text-secondary); font-size: var(--text-caption); }

	@media (max-width: 720px) {
		.narrow { width: calc(100% - 32px); }
		.stats { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 16px; }
		.stat:nth-child(3) { padding-left: 2px; border-left: 0; }
		.hero { padding: 18px 16px; }
		.row { gap: 12px; padding-right: 12px; }
		.result .pill { display: none; }
	}
</style>
