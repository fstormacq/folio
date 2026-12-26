<script lang="ts">
	import DayPlan from '$lib/components/DayPlan.svelte';
	import ProgressRings from '$lib/components/ProgressRings.svelte';
	import Timeline from '$lib/components/Timeline.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import CourseForm from '$lib/components/CourseForm.svelte';
	import BulkCourses from '$lib/components/BulkCourses.svelte';
	import SemesterForm from '$lib/components/SemesterForm.svelte';
	import {
		daysBetween, formatDayMonth, formatLongDate, formatNumber, formatPace, formatTime, formatWeekday, phaseLabels, planStatusLabels, planStatusTone, plural, relativeDays, trendLabels
	} from '$lib/format';
	import { insightText } from '$lib/client/insight.svelte';
	import type { CourseSummary, DayPlan as DayPlanData } from '$lib/types';

	let { data } = $props();

	const semester = $derived(data.activeSemester);
	const overview = $derived(data.overview);
	const courses = $derived(overview?.courses ?? []);
	const byId = $derived(new Map(courses.map((course) => [course.id, course])));
	const planned = $derived((overview?.planOrder ?? []).map((id) => byId.get(id)).filter((course): course is CourseSummary => Boolean(course)));
	const activePlans = $derived(planned.filter((course) => course.plan.chaptersPerDay !== null || course.plan.status === 'exam_today'));
	const backlog = $derived(courses.filter((course) => course.plan.notesBacklog > 0));
	const nextExam = $derived(
		[...courses].filter((course) => course.plan.daysLeft >= 0 && course.plan.status !== 'empty' && !(course.plan.examDateIsEstimated && course.plan.daysLeft <= 0))
			.sort((a, b) => a.plan.examDate.localeCompare(b.plan.examDate) || (a.examTime ?? '').localeCompare(b.examTime ?? ''))[0] ?? null
	);
	const exams = $derived(courses.filter((course) => course.plan.status !== 'empty').map((course) => ({ date: course.plan.examDate, label: course.name, estimated: course.plan.examDateIsEstimated })));

	const aiDay = insightText<DayPlanData>(() => data.day?.ai, () => '/suggestion');
	const dayPlan = $derived(aiDay.value ?? data.day?.plan ?? null);

	let addOpen = $state(false);
	let addMany = $state(false);

	const nextStep = $derived.by(() => {
		if (!overview?.nextPhaseDate || !semester || overview.phase === 'finished') return null;
		const when = relativeDays(daysBetween(data.today, overview.nextPhaseDate));
		const label = {
			upcoming: 'début des cours',
			courses: semester.preBlocusStartDate && data.today < semester.preBlocusStartDate ? 'pré-blocus' : 'blocus',
			pre_blocus: 'reprise des cours',
			break: 'examens',
			exams: 'fin de la session'
		}[overview.phase];
		return `${label.charAt(0).toUpperCase()}${label.slice(1)} ${when}`;
	});
</script>

<svelte:head><title>Aujourd’hui · Folio</title></svelte:head>

<main class="page">
	{#if !semester}
		<section class="welcome">
			<img class="welcome-mark" src="/branding/folio-favicon.svg" alt="" width="64" height="64" />
			<h1>{data.semesters.length ? 'Choisis un quadrimestre' : 'Bienvenue sur Folio'}</h1>
			<p class="subtitle">
				{data.semesters.length ? 'Aucun quadrimestre n’est affiché pour le moment.' : 'Trois étapes : les dates de ton quadrimestre, tes cours, puis c’est parti. Folio s’occupe du reste.'}
			</p>
		</section>
		{#if data.semesters.length}
			<p class="center"><a class="btn" href="/quadrimestres">Voir mes quadrimestres</a></p>
		{:else}
			<section class="card card-pad onboarding">
				<p class="step">Étape 1 sur 2</p>
				<h2>Les dates de ton quadrimestre</h2>
				<p class="footnote lead">Elles permettent de situer chaque jour : cours, blocus, examens.</p>
				<SemesterForm action="?/createSemester" submitLabel="Continuer" />
			</section>
		{/if}
	{:else if overview}
		<header class="page-title">
			<p class="date">{formatWeekday(data.today)}</p>
			<h1>Aujourd’hui</h1>
			<p class="subtitle">{phaseLabels[overview.phase]}{#if nextStep}&nbsp;· {nextStep}{/if}</p>
		</header>

		{#if courses.length === 0}
			<section class="card card-pad onboarding">
				<p class="step">Étape 2 sur 2</p>
				<h2>Ajoute tes cours</h2>
				<p class="footnote lead">Colle simplement la liste de tes cours. Tu pourras préciser les dates d’examen ensuite.</p>
				<BulkCourses semesterId={semester.id} submitLabel="Créer" />
			</section>
		{:else}
			{#if dayPlan}<div class="day"><DayPlan plan={dayPlan} choosing={aiDay.pending} /></div>{/if}

			<section class="hero">
				<article class="card card-pad countdown">
					{#if nextExam}
						<p class="caption">Prochain examen{nextExam.plan.examDateIsEstimated ? ' · date estimée' : ''}</p>
						<div class="count">
							<span class="number numeric">{nextExam.plan.daysLeft}</span>
							<span class="unit">{nextExam.plan.daysLeft === 0 ? 'C’est aujourd’hui' : nextExam.plan.daysLeft === 1 ? 'jour' : 'jours'}</span>
						</div>
						<a class="exam-link" href={`/cours/${nextExam.id}`}>
							<strong>{nextExam.name}</strong>
							<span>{formatWeekday(nextExam.plan.examDate)}{#if nextExam.examTime && !nextExam.plan.examDateIsEstimated} · {formatTime(nextExam.examTime)}{/if}</span>
						</a>
					{:else}
						<p class="caption">Examens</p>
						<p class="calm">Aucun examen à venir dans ce quadrimestre.</p>
					{/if}
				</article>
				<article class="card card-pad rings">
					<ProgressRings progress={overview.progress} size={132} legend label="Progression du quadrimestre" />
				</article>
			</section>

			<section class="section" aria-labelledby="plan-title">
				<div class="section-header">
					<h2 id="plan-title">Rythme par cours</h2>
					{#if overview.pace.neededPerDay > 0}<span class="meta">≈ {formatPace(overview.pace.neededPerDay, overview.inPages)} par jour pour tout finir à temps</span>{/if}
				</div>
				{#if activePlans.length}
					{#if overview.pace.neededPerDay > 0}
						<p class="footnote pace">
							{#if overview.pace.perDay === null}Ton rythme est en cours de mesure : encore quelques jours de cette période et Folio pourra te situer.
							{:else if overview.pace.perDay === 0}Aucun chapitre terminé ces derniers jours.
							{:else}Ton rythme sur {overview.pace.days} jours, tous cours confondus : <strong class="numeric">{formatPace(overview.pace.perDay, overview.inPages)} par jour</strong>{#if overview.pace.trend}, {trendLabels[overview.pace.trend]}{/if}.{/if}
							{#if overview.inPages}<span class="unit-note">Pages ajustées selon l’effort.</span>{/if}
						</p>
					{/if}
					<div class="group">
						{#each activePlans as course (course.id)}
							<a class="plan-row" href={`/cours/${course.id}`}>
								<span class="plan-copy">
									<strong>{course.name}</strong>
									<span class="caption">
										{course.plan.status === 'exam_today' ? 'Examen aujourd’hui' : `Examen ${relativeDays(course.plan.daysLeft)} · ${formatDayMonth(course.plan.examDate)}`}{course.plan.examDateIsEstimated ? ' (estimée)' : ''}
										· {course.plan.remaining}/{course.plan.total} à étudier
									</span>
								</span>
								<span class="plan-load">
									{#if course.plan.percentPerDay !== null}
										<span class="per-day numeric">{formatNumber(course.plan.percentPerDay)} %<small>/jour</small></span>
										<span class="caption numeric">≈ {formatNumber(course.plan.chaptersPerDay ?? 0)} chap.</span>
									{/if}
								</span>
								<span class={`pill ${planStatusTone[course.plan.status]}`}>{planStatusLabels[course.plan.status]}</span>
								<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
							</a>
						{/each}
					</div>
				{:else}
					<div class="card card-pad calm-card">
						<p>{courses.some((course) => course.plan.status === 'undated') ? 'Fixe la date de tes examens pour obtenir un plan quotidien.' : courses.some((course) => course.plan.status === 'empty') ? 'Ajoute des chapitres à tes cours pour obtenir un plan quotidien.' : 'Rien à planifier : tout est étudié ou les examens sont passés.'}</p>
					</div>
				{/if}
				{#if backlog.length}
					<div class="backlog">
						<p class="caption">À rattraper</p>
						<ul>
							{#each backlog as course (course.id)}
								<li><a href={`/cours/${course.id}`}>{plural(course.plan.notesBacklog, 'chapitre vu', 'chapitres vus')} sans notes en <strong>{course.name}</strong></a></li>
							{/each}
						</ul>
					</div>
				{/if}
			</section>

			<section class="section" aria-labelledby="timeline-title">
				<div class="section-header"><h2 id="timeline-title">{semester.name}</h2><span class="meta">{formatLongDate(semester.startDate)} – {formatLongDate(semester.endDate)}</span></div>
				<div class="card card-pad"><Timeline {semester} today={data.today} {exams} /></div>
			</section>
		{/if}

		{#if courses.length}
			<section class="section" id="cours" aria-labelledby="courses-title">
				<div class="section-header">
					<h2 id="courses-title">Cours</h2>
					<button class="link" type="button" onclick={() => { addMany = false; addOpen = true; }}>Nouveau cours</button>
				</div>
				<div class="course-grid">
					{#each courses as course (course.id)}
						<a class="card course-card" href={`/cours/${course.id}`}>
							<ProgressRings progress={course.progress} size={56} label={course.name} />
							<span class="course-copy">
								<strong>{course.name}</strong>
								<span class="caption">
									{#if course.plan.status === 'empty'}Aucun chapitre
									{:else}{plural(course.chapterCount, 'chapitre')} · examen {course.plan.examDateIsEstimated ? 'non daté' : formatDayMonth(course.plan.examDate)}{/if}
								</span>
								{#if course.plan.status !== 'empty'}<span class={`pill ${planStatusTone[course.plan.status]}`}>{planStatusLabels[course.plan.status]}</span>{/if}
							</span>
						</a>
					{/each}
				</div>
			</section>
		{/if}
	{/if}
</main>

{#if addOpen && semester}
	<Sheet bind:open={addOpen} title={addMany ? 'Ajouter plusieurs cours' : 'Nouveau cours'}>
		{#if addMany}
			<BulkCourses semesterId={semester.id} onDone={() => (addOpen = false)} />
		{:else}
			<CourseForm semesterId={semester.id} action="?/createCourse" submitLabel="Créer le cours" minExamDate={semester.startDate} fallbackExamDate={semester.examStartDate} onDone={() => (addOpen = false)} />
		{/if}
		<button class="link switch" type="button" onclick={() => (addMany = !addMany)}>{addMany ? 'Ajouter un seul cours avec ses détails' : 'Ajouter plusieurs cours d’un coup'}</button>
	</Sheet>
{/if}

<style>
	.date { color: var(--text-secondary); font-size: var(--text-body); font-weight: 500; }
	.date::first-letter { text-transform: uppercase; }
	.welcome { display: grid; justify-items: center; gap: 10px; margin: 24px auto 28px; max-width: 520px; text-align: center; }
	.welcome-mark { width: 64px; height: 64px; border-radius: 16px; box-shadow: var(--shadow-m); }
	.welcome .subtitle { color: var(--text-secondary); font-size: var(--text-headline); }
	.center { text-align: center; }
	.onboarding { max-width: 640px; margin: 0 auto; }
	.onboarding h2 { margin-top: 4px; }
	.onboarding .lead { margin: 6px 0 20px; }
	.step { color: var(--accent); font-size: var(--text-footnote); font-weight: 600; }

	.day { margin-bottom: 24px; }
	.day :global(.section) { margin-top: 0; }
	.hero { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
	.countdown { display: grid; align-content: space-between; gap: 12px; }
	.count { display: flex; align-items: baseline; gap: 10px; }
	.number { font-family: var(--font-rounded); font-size: 64px; font-weight: 700; line-height: .9; letter-spacing: -.045em; font-variant-numeric: tabular-nums; }
	.unit { color: var(--text-secondary); font-size: 17px; font-weight: 560; }
	.exam-link { display: grid; gap: 2px; width: fit-content; text-decoration: none; }
	.exam-link strong { font-size: var(--text-headline); }
	.exam-link span { color: var(--text-secondary); }
	.exam-link span::first-letter { text-transform: uppercase; }
	.exam-link:hover strong { color: var(--accent); }
	.calm { color: var(--text-secondary); }
	.rings { display: grid; place-items: center; }

	.pace { margin: 0 4px 10px; color: var(--text-secondary); }
	.pace strong { color: var(--text); font-weight: 640; }
	.unit-note { color: var(--text-tertiary); }
	.plan-row { display: grid; grid-template-columns: minmax(0, 1fr) auto auto 16px; align-items: center; gap: 14px; min-height: 68px; padding: 10px 14px 10px 18px; text-decoration: none; transition: background var(--duration-fast) ease; }
	.plan-row:hover { background: var(--surface-secondary); }
	.plan-copy { display: grid; gap: 2px; min-width: 0; }
	.plan-copy strong { overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
	.plan-load { display: grid; justify-items: end; }
	.per-day { font-family: var(--font-rounded); font-size: 20px; font-weight: 700; letter-spacing: -.02em; }
	.per-day small { color: var(--text-secondary); font-size: 12px; font-weight: 600; }
	.chevron { width: 16px; height: 16px; fill: none; stroke: var(--text-tertiary); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
	.calm-card p { color: var(--text-secondary); }
	.backlog { margin-top: 14px; padding: 0 6px; }
	.backlog ul { display: grid; gap: 4px; margin: 6px 0 0; padding: 0; list-style: none; }
	.backlog a { color: var(--warning); font-size: var(--text-footnote); text-decoration: none; }
	.backlog a:hover { text-decoration: underline; }

	.course-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
	.course-card { display: flex; align-items: center; gap: 14px; min-height: 88px; padding: 14px 16px; text-decoration: none; transition: transform var(--duration-fast) var(--ease-spring), box-shadow var(--duration-fast) ease; }
	.course-card:hover { box-shadow: var(--shadow-m); transform: translateY(-1px); }
	.course-card:active { transform: scale(.98); }
	.course-copy { display: grid; justify-items: start; gap: 3px; min-width: 0; }
	.course-copy strong { max-width: 100%; overflow: hidden; font-weight: 620; text-overflow: ellipsis; white-space: nowrap; }
	.switch { display: block; margin-top: 14px; font-size: var(--text-footnote); }

	@media (max-width: 720px) {
		.hero { grid-template-columns: minmax(0, 1fr); }
		.number { font-size: 60px; }
		.plan-row { grid-template-columns: minmax(0, 1fr) auto 16px; padding-left: 14px; }
		.plan-row .pill { display: none; }
	}
</style>
