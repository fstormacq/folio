<script lang="ts">
	import FolioBrand from '$lib/components/FolioBrand.svelte';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';

	type Axis = 'seen' | 'notes' | 'study';
	type Chapter = {
		id: string;
		title: string;
		description: string | null;
		seenStatus: string;
		seenStartedOn: string | null;
		seenCompletedOn: string | null;
		notesStatus: string;
		notesStartedOn: string | null;
		notesCompletedOn: string | null;
		studyStatus: string;
		studyStartedOn: string | null;
		studyCompletedOn: string | null;
	};
	type Course = { id: string; name: string; universityCode: string | null; description: string | null; credits: number | null; chapters: Chapter[] };
	type Semester = { id: string; name: string; academicYear: string | null; startDate: string; preBlocusStartDate: string | null; preBlocusEndDate: string | null; breakDate: string; examStartDate: string; endDate: string };
	type PageData = { isAdmin: boolean; semesters: Semester[]; activeSemesterId: string | null; expandedCourseId: string | null; expandedChapterId: string | null; activeSemester: Semester | null; phase: string | null; temporalProgress: number | null; nextPhaseDate: string | null; daysUntilExams: number | null; today: string; courses: Course[] };

	export let data: PageData;
	export let form: { error?: string; courseError?: boolean; courseName?: string } | null = null;

	const axes: { id: Axis; label: string; doneLabel: string }[] = [
		{ id: 'seen', label: 'Matière vue', doneLabel: 'Vu' },
		{ id: 'notes', label: 'Notes', doneLabel: 'Notes prêtes' },
		{ id: 'study', label: 'Étude', doneLabel: 'Étudié' }
	];
	const axisShortLabels: Record<Axis, string> = { seen: 'V', notes: 'N', study: 'É' };
	const stateLabels: Record<string, string> = { not_started: 'Non commencé', in_progress: 'En cours', done: 'Terminé' };
	const phaseLabels: Record<string, string> = { upcoming: 'À venir', courses: 'Cours', pre_blocus: 'Pré-blocus', break: 'Blocus', exams: 'Examens', finished: 'Terminé' };
	const nextPhaseLabels: Record<string, string> = { upcoming: 'début du quadrimestre', courses: 'début du blocus', pre_blocus: 'reprise des cours', break: 'début des examens', exams: 'fin du quadrimestre' };
	const dateFormatter = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

	function progressFor(chapters: Chapter[], axis: Axis) {
		if (chapters.length === 0) return null;
		const done = chapters.filter((chapter) => chapter[`${axis}Status` as keyof Chapter] === 'done').length;
		return { done, total: chapters.length, percent: Math.round((done / chapters.length) * 100) };
	}

	function overallProgress(axis: Axis) {
		return progressFor(data.courses.flatMap((course) => course.chapters), axis);
	}

	function totalChapterCount() {
		return data.courses.reduce((total, course) => total + course.chapters.length, 0);
	}

	function nextPhaseLabel(phase: string | null, semester: Semester) {
		if (phase === 'courses' && semester.preBlocusStartDate && data.today < semester.preBlocusStartDate) return 'début du pré-blocus';
		return phase ? nextPhaseLabels[phase] : '';
	}

	function formatDate(value: string | null) {
		if (!value) return 'Non renseignée';
		return dateFormatter.format(new Date(`${value}T00:00:00.000Z`));
	}

	function axisRows(chapter: Chapter) {
		return axes.map((axis) => ({
			...axis,
			status: chapter[`${axis.id}Status` as keyof Chapter] as string,
			startedOn: chapter[`${axis.id}StartedOn` as keyof Chapter] as string | null,
			completedOn: chapter[`${axis.id}CompletedOn` as keyof Chapter] as string | null
		}));
	}

	function chapterProgressSummary(chapter: Chapter) {
		return axisRows(chapter).map((axis) => `${axis.label} : ${stateLabels[axis.status]}`).join(' · ');
	}

	function confirmDateReset(event: SubmitEvent) {
		const formElement = event.currentTarget as HTMLFormElement;
		const values = new FormData(formElement);
		if (values.get('status') === 'not_started' && (values.get('startedOn') || values.get('completedOn'))) {
			if (!window.confirm('Revenir à « Non commencé » effacera les dates de cet axe. Continuer ?')) event.preventDefault();
		}
	}
</script>

	<svelte:head><title>Folio · Quadrimestres</title></svelte:head>

<main class="app-shell">
	<header class="topbar">
		<FolioBrand />
		<div class="topbar-actions">
			{#if data.isAdmin}<a class="button secondary" href="/admin/users">Comptes</a>{/if}
			<ThemeToggle />
			<form method="POST" action="?/logout"><button class="button quiet logout-button" type="submit" aria-label="Se déconnecter" title="Se déconnecter"><svg class="logout-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4H5v16h5" /><path d="M13 8l4 4-4 4M8 12h9" /></svg><span class="logout-label">Se déconnecter</span></button></form>
		</div>
	</header>

	{#if form?.error && !form.courseError}<p class="error page-error" role="alert">{form.error}</p>{/if}

	<section class="page-heading">
		<div>
			<p class="eyebrow">Espace personnel</p>
			<h1>Mes quadrimestres</h1>
			<p class="muted">Suis la matière vue, tes notes et ton étude chapitre par chapitre.</p>
		</div>
	</section>

	<section class="semester-toolbar" aria-label="Navigation des quadrimestres">
		{#if data.semesters.length > 0}
			<form method="POST" action="?/selectSemester" class="semester-picker surface">
				<label for="semester-choice">Quadrimestre</label>
				<select id="semester-choice" name="semesterId" value={data.activeSemesterId ?? ''}>
					{#each data.semesters as semester (semester.id)}<option value={semester.id}>{semester.name}</option>{/each}
				</select>
				<button class="button secondary" type="submit">Afficher</button>
			</form>
		{/if}
		<details class="semester-add-menu">
			<summary class="button">＋ <span>Quadrimestre</span></summary>
			<div class="semester-popover surface">
				<div class="popover-heading"><p class="eyebrow">Nouvelle période</p><h2>Ajouter un quadrimestre</h2></div>
				<form method="POST" action="?/createSemester" class="form-grid">
					<label>Nom<input name="name" placeholder="Q1 — 2026–2027" maxlength="120" required /></label>
					<label>Année académique <span class="optional">Facultative</span><input name="academicYear" placeholder="2026–2027" maxlength="32" /></label>
					<label>Date de début<input type="date" name="startDate" required /></label>
					<label>Début du pré-blocus <span class="optional">Facultatif</span><input type="date" name="preBlocusStartDate" /></label>
					<label>Fin du pré-blocus <span class="optional">Facultative</span><input type="date" name="preBlocusEndDate" /></label>
					<label>Début du blocus<input type="date" name="breakDate" required /></label>
					<label>Début des examens<input type="date" name="examStartDate" required /></label>
					<label>Fin des examens<input type="date" name="endDate" required /></label>
					<p class="hint wide">Les deux dates du pré-blocus sont facultatives, mais doivent être renseignées ensemble.</p>
					<div class="wide"><button type="submit">Créer le quadrimestre</button></div>
				</form>
			</div>
		</details>
	</section>

	{#if data.activeSemester}
		<section class="semester-banner surface" aria-labelledby="semester-title">
			<div class="banner-heading">
				<div>
					<p class="eyebrow">{data.phase ? phaseLabels[data.phase] : ''}</p>
					<h2 id="semester-title">{data.activeSemester.name}</h2>
					{#if data.activeSemester.academicYear}<p class="muted">Année académique {data.activeSemester.academicYear}</p>{/if}
				</div>
				<span class="today-pill">Aujourd’hui · {formatDate(data.today)}</span>
			</div>
			<div class="time-progress">
				<div class="progress-caption"><span>Temps écoulé dans le quadrimestre</span><strong>{Math.round(data.temporalProgress ?? 0)} %</strong></div>
				<progress value={data.temporalProgress ?? 0} max="100" aria-label="Temps écoulé dans le quadrimestre"></progress>
				<div class="progress-footnote">
					{#if data.nextPhaseDate && data.phase}
					<span>Prochaine étape : {nextPhaseLabel(data.phase, data.activeSemester)} · {formatDate(data.nextPhaseDate)}</span>
					{/if}
					{#if data.daysUntilExams !== null}
						<span>{data.daysUntilExams === 0 ? 'Examens aujourd’hui' : `Examens dans ${data.daysUntilExams} jour${data.daysUntilExams === 1 ? '' : 's'}`}</span>
					{/if}
				</div>
			</div>
			<dl class="date-grid">
				<div><dt>Début</dt><dd>{formatDate(data.activeSemester.startDate)}</dd></div>
				<div><dt>Début du pré-blocus</dt><dd>{formatDate(data.activeSemester.preBlocusStartDate)}</dd></div>
				<div><dt>Fin du pré-blocus</dt><dd>{formatDate(data.activeSemester.preBlocusEndDate)}</dd></div>
				<div><dt>Début du blocus</dt><dd>{formatDate(data.activeSemester.breakDate)}</dd></div>
				<div><dt>Début des examens</dt><dd>{formatDate(data.activeSemester.examStartDate)}</dd></div>
				<div><dt>Fin</dt><dd>{formatDate(data.activeSemester.endDate)}</dd></div>
			</dl>
			<details class="semester-edit">
				<summary class="button secondary">Modifier ce quadrimestre</summary>
				<form method="POST" action="?/updateSemester" class="form-grid semester-edit-form">
					<input type="hidden" name="semesterId" value={data.activeSemester.id} />
					<label>Nom<input name="name" value={data.activeSemester.name} maxlength="120" required /></label>
					<label>Année académique <span class="optional">Facultative</span><input name="academicYear" value={data.activeSemester.academicYear ?? ''} maxlength="32" /></label>
					<label>Date de début<input type="date" name="startDate" value={data.activeSemester.startDate} required /></label>
					<label>Début du pré-blocus <span class="optional">Facultatif</span><input type="date" name="preBlocusStartDate" value={data.activeSemester.preBlocusStartDate ?? ''} /></label>
					<label>Fin du pré-blocus <span class="optional">Facultative</span><input type="date" name="preBlocusEndDate" value={data.activeSemester.preBlocusEndDate ?? ''} /></label>
					<label>Début du blocus<input type="date" name="breakDate" value={data.activeSemester.breakDate} required /></label>
					<label>Début des examens<input type="date" name="examStartDate" value={data.activeSemester.examStartDate} required /></label>
					<label>Fin des examens<input type="date" name="endDate" value={data.activeSemester.endDate} required /></label>
					<p class="hint wide">Le pré-blocus est une période facultative comprise entre le début du quadrimestre et le début du blocus.</p>
					<div class="wide"><button type="submit">Enregistrer</button></div>
				</form>
			</details>
		</section>

		<section class="overall-progress surface" aria-labelledby="overall-progress-title">
			<div class="overall-progress-heading">
				<div>
					<p class="eyebrow">Vue d’ensemble</p>
					<h2 id="overall-progress-title">Progression générale</h2>
					<p class="muted">Sur tous les cours de ce quadrimestre</p>
				</div>
				<p class="overall-progress-count">{data.courses.length} cours · {totalChapterCount()} chapitres</p>
			</div>
			<div class="overall-progress-rings" role="group" aria-label="Progression des chapitres tous cours confondus">
				{#each axes as axis (axis.id)}
					{@const progress = overallProgress(axis.id)}
					<div class="overall-progress-item" role="group" aria-label={progress ? `${axis.label} : ${progress.done} sur ${progress.total} chapitres terminés, ${progress.percent} %` : `${axis.label} : aucun chapitre renseigné`}>
						<svg class="progress-ring" viewBox="0 0 48 48" aria-hidden="true">
							<circle class="progress-ring-track" cx="24" cy="24" r="20" />
							<circle class="progress-ring-value" cx="24" cy="24" r="20" stroke-dashoffset={(100 - (progress?.percent ?? 0)) * 1.2566} />
							<text x="24" y="27">{progress ? `${progress.percent}%` : '—'}</text>
						</svg>
						<span class="progress-ring-label">{axis.id === 'seen' ? 'Vu' : axis.id === 'notes' ? 'Notes' : 'Étudié'}</span>
						<span class="progress-ring-count">{progress ? `${progress.done}/${progress.total}` : '—'}</span>
					</div>
				{/each}
			</div>
		</section>

		<div class="section-heading course-section-heading">
			<div><p class="eyebrow">Matière</p><h2>Cours</h2></div>
			<div class="section-heading-actions">
				<span class="count-pill">{data.courses.length} cours</span>
				<details class="course-create-menu" open={form?.courseError}>
					<summary class="button">＋ <span>Nouveau cours</span></summary>
					<div class="course-create-panel surface">
						<form method="POST" action="?/createCourse" class="course-create-form">
							<input type="hidden" name="semesterId" value={data.activeSemester.id} />
							<div class="course-create-row">
								<label for="new-course-name">Nom du cours<input id="new-course-name" name="name" maxlength="160" placeholder="Ex. Deep Learning" value={form?.courseName ?? ''} required /></label>
								<button type="submit">Ajouter</button>
							</div>
							{#if form?.courseError}<p class="error form-error" role="alert">{form.error}</p>{/if}
							<details class="optional-details">
								<summary>Ajouter un code, des crédits ou une description</summary>
								<div class="form-grid">
									<label>Code universitaire <span class="optional">Facultatif</span><input name="universityCode" maxlength="80" /></label>
									<label>Crédits <span class="optional">Facultatifs</span><input name="credits" type="number" min="0" step="any" /></label>
									<label class="wide">Description <span class="optional">Facultative</span><textarea name="description" maxlength="2000" rows="2"></textarea></label>
								</div>
							</details>
						</form>
					</div>
				</details>
			</div>
		</div>

		{#if data.courses.length === 0}
			<p class="empty-state surface">Aucun cours renseigné pour ce quadrimestre. Ajoute ton premier cours ci-dessous.</p>
		{/if}

		<div class="course-list">
			{#each data.courses as course (course.id)}
				<details class="course-card surface" open={data.expandedCourseId === course.id}>
					<summary>
						<span class="summary-copy">
							<span class="summary-title"><strong>{course.name}</strong>{#if course.universityCode}<span class="code-pill">{course.universityCode}</span>{/if}</span>
							<span class="summary-meta">{course.chapters.length} chapitre{course.chapters.length === 1 ? '' : 's'} renseigné{course.chapters.length === 1 ? '' : 's'} · {course.credits === null ? 'crédits non renseignés' : `${course.credits} crédits`}</span>
						</span>
						<span class="summary-trailing">
							<span class="course-progress" aria-label="Progression du cours">
								{#each axes as axis (axis.id)}
									{@const progress = progressFor(course.chapters, axis.id)}
									<span class="course-progress-item" role="group" aria-label={progress ? `${axis.label} : ${progress.done} sur ${progress.total} chapitres renseignés, ${progress.percent} % terminés` : `${axis.label} : aucun chapitre renseigné`}>
										<svg class="progress-ring" viewBox="0 0 48 48" aria-hidden="true">
											<circle class="progress-ring-track" cx="24" cy="24" r="20" />
											<circle class="progress-ring-value" cx="24" cy="24" r="20" stroke-dashoffset={(100 - (progress?.percent ?? 0)) * 1.2566} />
											<text x="24" y="27">{progress ? `${progress.percent}%` : '—'}</text>
										</svg>
										<span class="progress-ring-label">{axis.id === 'seen' ? 'Vu' : axis.id === 'notes' ? 'Notes' : 'Étudié'}</span>
										<span class="progress-ring-count">{progress ? `${progress.done}/${progress.total}` : '—'}</span>
									</span>
								{/each}
							</span>
							<span class="course-toggle" aria-hidden="true"></span>
						</span>
					</summary>
					<div class="course-body">
						{#if course.description}<p class="course-description">{course.description}</p>{/if}
						<details class="edit-disclosure">
							<summary>Modifier le cours</summary>
							<form method="POST" action="?/updateCourse" class="form-grid edit-form">
								<input type="hidden" name="courseId" value={course.id} />
								<label>Nom du cours<input name="name" maxlength="160" value={course.name} required /></label>
								<label>Code universitaire <span class="optional">Facultatif</span><input name="universityCode" maxlength="80" value={course.universityCode ?? ''} /></label>
								<label>Crédits <span class="optional">Facultatifs</span><input name="credits" type="number" min="0" step="any" value={course.credits ?? ''} /></label>
								<label class="wide">Description <span class="optional">Facultative</span><textarea name="description" maxlength="2000" rows="2">{course.description ?? ''}</textarea></label>
								<div class="wide"><button type="submit">Enregistrer le cours</button></div>
							</form>
						</details>
						<div class="chapter-list">
							{#if course.chapters.length === 0}
								<p class="empty-inline">Aucun chapitre renseigné.</p>
							{/if}
							{#each course.chapters as chapter (chapter.id)}
								<details id={`chapter-${chapter.id}`} class="chapter-card" open={data.expandedChapterId === chapter.id}>
									<summary class="chapter-summary">
										<span class="chapter-summary-copy">
											<strong>{chapter.title}</strong>
											{#if chapter.description}<span>{chapter.description}</span>{/if}
										</span>
										<span class="chapter-summary-trailing">
											<span class="chapter-progress-indicators" role="img" aria-label={chapterProgressSummary(chapter)} title={chapterProgressSummary(chapter)}>
												{#each axisRows(chapter) as axis (axis.id)}
													<span class="chapter-progress-indicator" aria-hidden="true">
														<span class="chapter-status-dot" class:progress={axis.status === 'in_progress'} class:done={axis.status === 'done'}></span>
														<span>{axisShortLabels[axis.id]}</span>
													</span>
												{/each}
											</span>
											<span class="chapter-toggle" aria-hidden="true"></span>
										</span>
									</summary>
									<div class="chapter-content">
										<details class="edit-disclosure chapter-edit-disclosure">
											<summary>Modifier le chapitre</summary>
											<form method="POST" action="?/updateChapter" class="form-grid edit-form">
												<input type="hidden" name="chapterId" value={chapter.id} />
												<label>Nom du chapitre<input name="title" maxlength="200" value={chapter.title} required /></label>
												<label class="wide">Description <span class="optional">Facultative</span><input name="description" maxlength="1000" value={chapter.description ?? ''} /></label>
												<div class="wide"><button type="submit">Enregistrer le chapitre</button></div>
											</form>
										</details>
										<div class="axis-grid">
											{#each axisRows(chapter) as axis (axis.id)}
												<form method="POST" action="?/updateChapterAxis" class="axis-form" onsubmit={confirmDateReset}>
													<input type="hidden" name="chapterId" value={chapter.id} />
													<input type="hidden" name="axis" value={axis.id} />
													<label class="axis-label" for={`${chapter.id}-${axis.id}-state`}>{axis.label}</label>
													<select id={`${chapter.id}-${axis.id}-state`} name="status" value={axis.status}>
														<option value="not_started">Non commencé</option>
														<option value="in_progress">En cours</option>
														<option value="done">{axis.doneLabel}</option>
													</select>
													<div class="date-inputs">
														<label for={`${chapter.id}-${axis.id}-start`}>Début <input id={`${chapter.id}-${axis.id}-start`} type="date" name="startedOn" max={data.today} value={axis.startedOn ?? ''} /></label>
														<label for={`${chapter.id}-${axis.id}-end`}>Fin <input id={`${chapter.id}-${axis.id}-end`} type="date" name="completedOn" max={data.today} value={axis.completedOn ?? ''} /></label>
													</div>
													<div class="axis-footer"><span class={axis.status === 'done' ? 'state-badge state-done' : axis.status === 'in_progress' ? 'state-badge state-progress' : 'state-badge'}>{axis.status === 'done' ? axis.doneLabel : stateLabels[axis.status]}</span><button class="button small secondary" type="submit">Enregistrer</button></div>
												</form>
											{/each}
										</div>
									</div>
								</details>
							{/each}
						</div>
						<form id={`chapter-create-${course.id}`} method="POST" action="?/createChapter" class="inline-create chapter-create">
							<input type="hidden" name="courseId" value={course.id} />
							<label class="sr-only" for={`${course.id}-new-chapter`}>Nom du nouveau chapitre pour {course.name}</label>
							<input class="chapter-title-input" id={`${course.id}-new-chapter`} name="title" maxlength="200" placeholder="Nom du chapitre" required />
							<label class="sr-only" for={`${course.id}-new-chapter-description`}>Description du chapitre (facultative)</label>
							<input class="chapter-description-input" id={`${course.id}-new-chapter-description`} name="description" maxlength="1000" placeholder="Description courte (facultative)" />
							<button class="button secondary" type="submit">Ajouter un chapitre</button>
						</form>
					</div>
				</details>
			{/each}
		</div>

	{/if}

	{#if !data.activeSemester}
		<section class="empty-start surface">
			<div class="empty-icon" aria-hidden="true">＋</div>
			<h2>{data.semesters.length === 0 ? 'Commence par créer un quadrimestre' : 'Sélectionne un quadrimestre'}</h2>
			<p class="muted">Ajoute les dates de cours, de blocus et d’examens. Tu pourras ensuite y rattacher tes cours et chapitres.</p>
		</section>
	{/if}

	<footer class="page-footer">Données privées, enregistrées sur cette installation.</footer>
</main>
