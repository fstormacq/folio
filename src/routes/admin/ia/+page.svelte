<script lang="ts">
	import { deserialize, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import AiText from '$lib/components/AiText.svelte';
	import AiWriting from '$lib/components/AiWriting.svelte';
	import { coursePhrases, sessionPhrases } from '$lib/client/writing-phrases';
	import ConfirmButton from '$lib/components/ConfirmButton.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { submit } from '$lib/client/forms';
	import { formatLongDate, plural } from '$lib/format';
	import type { SubmitFunction } from '@sveltejs/kit';

	let { data, form } = $props();

	type Feature = 'sessionMessages' | 'courseAnalysis' | 'dailyPlan';
	const features: { key: Feature; label: string; short: string; hint: string }[] = [
		{ key: 'sessionMessages', label: 'Messages d’examens', short: 'Examens', hint: 'Message de session et conseil pour chaque examen à venir, sur la page Examens.' },
		{ key: 'courseAnalysis', label: 'Analyse des cours', short: 'Cours', hint: 'Résumé de l’avancement et prochaine étape, sur la page de chaque cours.' },
		{ key: 'dailyPlan', label: 'Suggestion du jour', short: 'Jour', hint: 'L’IA choisit et ordonne les tâches de « Que faire aujourd’hui » pendant le blocus et la session. Désactivée, Folio les choisit avec ses propres règles.' }
	];
	// All under 4 GB, with an explicit quantization: "qwen3.5:2b" alone is the heavier q8_0 build.
	const suggestions = [
		{ name: 'granite4.2:3b-q4_K_M', note: '2,2 Go, le plus fiable' },
		{ name: 'qwen3.5:2b-q4_K_M', note: '1,9 Go, le plus rapide' },
		{ name: 'qwen3.5:4b-q4_K_M', note: '3,3 Go' },
		{ name: 'ministral-3:3b', note: '3 Go, de Mistral, bon en français' },
		{ name: 'qwen3:4b-instruct', note: '2,5 Go' }
	];
	const keepAliveLabels = { '0': 'Aussitôt', '1m': '1 min', '5m': '5 min', '30m': '30 min' } as const;
	const timeFormat = new Intl.DateTimeFormat('fr-BE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

	const sizeFormat = new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 1 });
	const size = (bytes: number) => (bytes >= 1e9 ? `${sizeFormat.format(bytes / 1e9)} Go` : `${sizeFormat.format(bytes / 1e6)} Mo`);
	const normalize = (name: string) => (name.trim().toLowerCase().includes(':') ? name.trim().toLowerCase() : `${name.trim().toLowerCase()}:latest`);
	const same = (a: string, b: string) => normalize(a) === normalize(b);
	const installed = (name: string | null) => name !== null && name.trim() !== '' && data.models.some((model) => same(model.name, name));
	const totalSize = $derived(data.models.reduce((sum, model) => sum + model.size, 0));

	/** Features that would use this model, directly or as the default one. */
	const usersOf = (name: string) => features.filter(({ key }) => {
		const model = data.settings[key].model ?? data.defaultModel;
		return model !== null && same(model, name);
	});
	const isDefault = (name: string) => data.defaultModel !== null && same(data.defaultModel, name);
	const usage = (name: string) => [...(isDefault(name) ? ['Par défaut'] : []), ...usersOf(name).map((feature) => feature.label)].join(', ') || 'Inutilisé';
	/** "4.3B" → "4,3 milliards" */
	const parameters = (value: string) => {
		const match = /^([\d.]+)([BM])$/i.exec(value);
		return match ? `${sizeFormat.format(Number(match[1]))} ${match[2].toUpperCase() === 'B' ? 'milliards' : 'millions'}` : value;
	};

	let managedName = $state<string | null>(null);
	let manageOpen = $state(false);
	const managed = $derived(data.models.find((model) => model.name === managedName) ?? null);

	function deleteMessage(name: string, bytes: number) {
		const used = usersOf(name);
		const intro = `Le modèle sera effacé du serveur (${size(bytes)}). Tu pourras le télécharger à nouveau.`;
		if (!used.length) return intro;
		const fallback = !isDefault(name) && installed(data.defaultModel) ? `le modèle par défaut (${data.defaultModel}) prendra le relais` : 'Folio affichera ses messages habituels tant qu’aucun autre modèle n’est choisi';
		return `${intro} Il est utilisé pour : ${used.map((feature) => feature.label).join(', ')} ; ${fallback}.`;
	}

	const status = $derived(!data.configured ? 'Non configurée sur ce serveur' : data.reachable ? `Ollama connecté, ${plural(data.models.length, 'modèle')}` : 'Ollama injoignable');
	const pullPercent = $derived(data.pull?.total ? Math.round(((data.pull.completed ?? 0) / data.pull.total) * 100) : null);

	let pullName = $state('');
	const pullBlocked = $derived(installed(pullName) ? 'Déjà installé' : null);
	let testing = $state<Feature | null>(null);

	/** Submits the enclosing form as soon as a control changes: no "Save" button for settings. */
	function autoSubmit(event: Event) {
		(event.currentTarget as HTMLInputElement | HTMLSelectElement).form?.requestSubmit();
	}

	/** Settings save on change; the test buttons post the same form to ?/testModel. */
	const settingsForm: SubmitFunction = (input) => {
		if (input.action.search.includes('testModel')) testing = (input.submitter?.getAttribute('value') as Feature | null) ?? null;
		const after = submit({ reset: false })(input) as Exclude<ReturnType<SubmitFunction>, void | Promise<unknown>>;
		return async (options) => {
			try {
				await after(options);
			} finally {
				testing = null;
			}
		};
	};

	type Comparison = { model: string; state: 'waiting' | 'writing' | 'done' | 'error'; text: string; seconds: number };
	let compareFeature = $state<Feature>('sessionMessages');
	let pickedA = $state<string | null>(null);
	let pickedB = $state<string | null>(null);
	// Picks fall back to the first two models, also when a picked one gets deleted.
	const compareA = $derived(pickedA && installed(pickedA) ? pickedA : (data.models[0]?.name ?? ''));
	const compareB = $derived(pickedB && installed(pickedB) ? pickedB : (data.models.find((model) => model.name !== compareA)?.name ?? ''));
	let comparisons = $state<Comparison[]>([]);
	let comparedFeature = $state<Feature>('sessionMessages');
	const phrasesFor = { sessionMessages: sessionPhrases, courseAnalysis: coursePhrases, dailyPlan: sessionPhrases };
	const comparing = $derived(comparisons.some((item) => item.state === 'waiting' || item.state === 'writing'));

	/** One request per model, one after the other: each text shows up as soon as it is ready. */
	async function compare() {
		const feature = compareFeature;
		comparedFeature = feature;
		comparisons = [compareA, compareB].map((model) => ({ model, state: 'waiting', text: '', seconds: 0 }));
		for (const item of comparisons) {
			item.state = 'writing';
			try {
				const body = new FormData();
				body.append('feature', feature);
				body.append('model', item.model);
				const response = await fetch('?/testModel', { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
				const result = deserialize<{ test: { text: string; seconds: number } }, { error?: string }>(await response.text());
				if (result.type === 'success' && result.data) {
					item.text = result.data.test.text;
					item.seconds = result.data.test.seconds;
					item.state = 'done';
				} else {
					item.text = (result.type === 'failure' && result.data?.error) || 'Le test a échoué.';
					item.state = 'error';
				}
			} catch {
				item.text = 'Connexion interrompue pendant le test.';
				item.state = 'error';
			}
		}
	}

	// Follow a running download.
	$effect(() => {
		if (data.pull?.status !== 'running') return;
		const timer = setInterval(() => invalidateAll(), 1500);
		return () => clearInterval(timer);
	});
</script>

<svelte:head><title>Réglages IA · Folio</title></svelte:head>

<main class="page narrow">
	<header class="page-title">
		<h1>Réglages IA</h1>
		<p class="subtitle"><span class="dot" class:ok={data.reachable} aria-hidden="true"></span>{status}</p>
	</header>

	{#if !data.configured}
		<div class="card card-pad notice">
			<p><strong>L’IA locale n’est pas configurée.</strong></p>
			<p class="footnote">Ajoute un service Ollama et définis la variable <code>OLLAMA_URL</code> (par exemple <code>http://ollama:11434</code>), puis redémarre l’application. Le README détaille la marche à suivre, y compris sur TrueNAS.</p>
		</div>
	{:else}
		{#if !data.reachable}
			<div class="card card-pad notice warning">
				<p><strong>Ollama ne répond pas à {data.url}.</strong></p>
				<p class="footnote">Folio affiche ses messages habituels en attendant. Vérifie que le conteneur Ollama est démarré.</p>
			</div>
		{/if}

		<form method="POST" action="?/saveSettings" class="settings" use:enhance={settingsForm}>
			<div class="group">
				<div class="setting">
					<label class="setting-label" for="ai-enabled">Textes écrits par l’IA</label>
					<input id="ai-enabled" name="enabled" class="switch" type="checkbox" role="switch" checked={data.settings.enabled} onchange={autoSubmit} />
				</div>
			</div>
			<p class="group-footer">Désactivée, Folio affiche ses messages habituels. Le modèle tourne sur ce serveur : aucune donnée ne quitte ton réseau.</p>

			<h2 class="group-title">Mémoire</h2>
			<div class="group">
				<div class="setting">
					<span class="setting-label" id="keep-alive-label">Libérer la RAM après</span>
					<div class="segmented compact" role="radiogroup" aria-labelledby="keep-alive-label">
						{#each Object.entries(keepAliveLabels) as [value, label] (value)}
							<label><input type="radio" name="keepAlive" {value} checked={data.settings.keepAlive === value} onchange={autoSubmit} /><span>{label}</span></label>
						{/each}
					</div>
				</div>
			</div>
			<p class="group-footer">Durée pendant laquelle le modèle reste chargé après un texte. Plus courte, elle libère la RAM plus vite ; le prochain texte prend alors quelques secondes de plus.</p>

			{#each features as feature (feature.key)}
				{@const current = data.settings[feature.key]}
				<h2 class="group-title">{feature.label}</h2>
				<div class="group" class:dimmed={!data.settings.enabled}>
					<div class="setting" inert={!data.settings.enabled}>
						<label class="setting-label" for={`${feature.key}-enabled`}>Activer</label>
						<input id={`${feature.key}-enabled`} name={`${feature.key}Enabled`} class="switch" type="checkbox" role="switch" checked={current.enabled} onchange={autoSubmit} />
					</div>
					<div class="setting">
						<label class="setting-label" for={`${feature.key}-model`}>Modèle</label>
						<select id={`${feature.key}-model`} name={`${feature.key}Model`} value={current.model ?? ''} onchange={autoSubmit}>
							<option value="">Par défaut{data.defaultModel ? ` (${data.defaultModel})` : ' (aucun)'}</option>
							{#each data.models as model (model.name)}
								<option value={model.name}>{model.name}, {size(model.size)}</option>
							{/each}
							{#if current.model && !installed(current.model)}<option value={current.model}>{current.model} (non installé)</option>{/if}
						</select>
					</div>
					<div class="setting">
						<span class="setting-label secondary">Essai sur des données fictives</span>
						<button class="btn small secondary" type="submit" formaction="?/testModel" name="feature" value={feature.key} disabled={testing !== null || comparing || !data.reachable}>Tester</button>
					</div>
				</div>
				{#if testing === feature.key}
					<div class="test-result" role="status"><AiWriting label="Rédaction de l’essai…" lines={2} phrases={phrasesFor[feature.key]} /></div>
				{:else if form?.test?.feature === feature.key}
					<blockquote class="test-result">
						<p><AiText text={form.test.text} animate /></p>
						<footer>{form.test.model}, {sizeFormat.format(form.test.seconds)} s</footer>
					</blockquote>
				{/if}
				<p class="group-footer">{feature.hint}{#if (current.model ?? data.defaultModel) && !installed(current.model ?? data.defaultModel) && data.reachable}{' '}<strong class="warn">Le modèle {current.model ?? data.defaultModel} n’est pas installé.</strong>{/if}</p>
			{/each}
		</form>

		{#if data.loaded.length}
			<h2 class="group-title">En mémoire maintenant</h2>
			<div class="settings">
				<div class="group">
					{#each data.loaded as model (model.name)}
						<form method="POST" action="?/unloadModel" class="setting" use:enhance={submit()}>
							<input type="hidden" name="name" value={model.name} />
							<span class="setting-label">{model.name}<span class="meta"> · {size(model.size)}{model.expiresAt ? `, libéré vers ${timeFormat.format(new Date(model.expiresAt))}` : ''}</span></span>
							<button class="btn small secondary" type="submit">Libérer</button>
						</form>
					{/each}
				</div>
			</div>
		{/if}

		<h2 class="group-title split">Modèles installés{#if data.models.length}<span class="total">{size(totalSize)} au total</span>{/if}</h2>
		<div class="settings">
			<div class="group">
				{#each data.models as model (model.name)}
					<button type="button" class="setting model" aria-haspopup="dialog" onclick={() => { managedName = model.name; manageOpen = true; }}>
						<span class="copy">
							<span class="setting-label">{model.name}</span>
							<span class="meta">{usage(model.name)}</span>
						</span>
						<span class="meta numeric">{size(model.size)}</span>
						<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
					</button>
				{:else}
					<div class="setting"><span class="setting-label secondary">{data.reachable ? 'Aucun modèle installé.' : 'Liste indisponible.'}</span></div>
				{/each}
				<form method="POST" action="?/pullModel" class="setting pull" use:enhance={submit({ onSuccess: () => (pullName = '') })}>
					<label class="sr-only" for="pull-name">Nom du modèle à télécharger</label>
					<input id="pull-name" name="name" bind:value={pullName} placeholder="Nom du modèle, par ex. granite4.2:3b-q4_K_M" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="200" required />
					<button class="btn small" type="submit" disabled={!pullName.trim() || pullBlocked !== null || data.pull?.status === 'running' || !data.reachable}>{pullBlocked ?? 'Télécharger'}</button>
				</form>
			</div>
			{#if data.pull}
				<div class="pull-status" role="status">
					{#if data.pull.status === 'running'}
						<div class="pull-line">
							<span>
								{#if data.pull.phase === 'preparing'}Préparation {data.pull.kind === 'update' ? 'de la mise à jour' : 'du téléchargement'} de {data.pull.name}…
								{:else if data.pull.phase === 'finishing'}Vérification et installation de {data.pull.name}…
								{:else}{data.pull.kind === 'update' ? 'Mise à jour' : 'Téléchargement'} de {data.pull.name} : {pullPercent ?? 0} %<span class="meta numeric"> · {size(data.pull.completed ?? 0)} sur {size(data.pull.total ?? 0)}</span>{/if}
							</span>
							{#if data.pull.phase !== 'finishing'}
								<form method="POST" action="?/cancelPull" use:enhance={submit()}>
									<input type="hidden" name="name" value={data.pull.name} />
									<button class="link" type="submit">Annuler</button>
								</form>
							{/if}
						</div>
						<span class="meter" class:indeterminate={data.pull.phase !== 'downloading'}><span style={data.pull.phase === 'downloading' ? `width: ${pullPercent ?? 0}%` : undefined}></span></span>
					{:else if data.pull.status === 'done'}
						<span class="ok">{data.pull.name} {data.pull.kind === 'install' ? 'est installé' : data.pull.changed === false ? 'était déjà à jour' : data.pull.changed ? 'a été mis à jour' : 'est à jour'}.</span>
					{:else if data.pull.status === 'cancelled'}
						<span class="secondary">{data.pull.kind === 'update' ? 'Mise à jour' : 'Téléchargement'} de {data.pull.name} annulé{data.pull.kind === 'update' ? 'e' : ''}.</span>
					{:else}
						<span class="warn">Échec {data.pull.kind === 'update' ? 'de la mise à jour' : 'du téléchargement'} de {data.pull.name} : {data.pull.error}</span>
					{/if}
				</div>
			{/if}
			<p class="group-footer">
				Suggestions :
				{#each suggestions as suggestion, index (suggestion.name)}<button type="button" class="link" onclick={() => (pullName = suggestion.name)}>{suggestion.name}</button> ({installed(suggestion.name) ? 'installé' : suggestion.note}){index < suggestions.length - 1 ? ', ' : ''}{/each}.
				Tous tournent sans carte graphique ; prévois 1 à 2 Go de RAM en plus de leur taille.
			</p>
		</div>

		{#if data.models.length > 1}
			<h2 class="group-title">Comparer deux modèles</h2>
			<div class="settings">
				<div class="group">
					<div class="setting">
						<span class="setting-label" id="compare-feature-label">Texte</span>
						<div class="segmented compact" role="radiogroup" aria-labelledby="compare-feature-label">
							{#each features as feature (feature.key)}
								<label><input type="radio" name="compareFeature" value={feature.key} bind:group={compareFeature} disabled={comparing} /><span>{feature.short}</span></label>
							{/each}
						</div>
					</div>
					<div class="setting">
						<label class="setting-label" for="compare-a">Premier modèle</label>
						<select id="compare-a" bind:value={() => compareA, (value) => (pickedA = value)} disabled={comparing}>
							{#each data.models as model (model.name)}<option value={model.name}>{model.name}</option>{/each}
						</select>
					</div>
					<div class="setting">
						<label class="setting-label" for="compare-b">Second modèle</label>
						<select id="compare-b" bind:value={() => compareB, (value) => (pickedB = value)} disabled={comparing}>
							{#each data.models as model (model.name)}<option value={model.name}>{model.name}</option>{/each}
						</select>
					</div>
					<div class="setting">
						<span class="setting-label secondary">Même essai fictif pour les deux</span>
						<button class="btn small" type="button" onclick={compare} disabled={comparing || testing !== null || compareA === compareB}>Comparer</button>
					</div>
				</div>
				{#if comparisons.length}
					<div class="versus">
						{#each comparisons as item, index (index)}
							<article class="card card-pad" aria-busy={item.state === 'waiting' || item.state === 'writing'}>
								<h3>{item.model}</h3>
								<div aria-live="polite">
									{#if item.state === 'waiting'}<p class="footnote">En attente du premier modèle.</p>
									{:else if item.state === 'writing'}<AiWriting label="Rédaction…" lines={3} phrases={phrasesFor[comparedFeature]} />
									{:else if item.state === 'error'}<p class="warn">{item.text}</p>
									{:else}<p><AiText text={item.text} animate /></p>{/if}
								</div>
								{#if item.state === 'done'}<p class="footnote numeric">{sizeFormat.format(item.seconds)} s</p>{/if}
							</article>
						{/each}
					</div>
				{/if}
				<p class="group-footer">Les modèles écrivent l’un après l’autre. La durée comprend le chargement en mémoire, libérée après chaque texte.</p>
			</div>
		{/if}
	{/if}

	<h2 class="group-title">Cache</h2>
	<div class="settings">
		<form method="POST" action="?/clearCache" class="group" use:enhance={submit()}>
			<div class="setting">
				<span class="setting-label">{plural(data.cachedCount, 'texte')} en cache</span>
				<button class="btn small secondary" type="submit" disabled={data.cachedCount === 0}>Vider</button>
			</div>
		</form>
		<p class="group-footer">Les textes sont réécrits automatiquement quand les données d’un cours ou de la session changent, au plus une fois par jour sinon.</p>
	</div>
</main>

{#if managed}
	{#key managed.name}
		<Sheet bind:open={manageOpen} title={managed.name} subtitle={usage(managed.name)}>
			<div class="settings">
				<dl class="group details">
					<div class="setting"><dt>Taille</dt><dd class="numeric">{size(managed.size)}</dd></div>
					{#if managed.parameterSize}<div class="setting"><dt>Paramètres</dt><dd>{parameters(managed.parameterSize)}</dd></div>{/if}
					{#if managed.quantization}<div class="setting"><dt>Quantification</dt><dd>{managed.quantization}</dd></div>{/if}
					{#if managed.family}<div class="setting"><dt>Famille</dt><dd>{managed.family}</dd></div>{/if}
					{#if managed.modifiedAt}<div class="setting"><dt>Installé ou mis à jour</dt><dd>{formatLongDate(managed.modifiedAt.slice(0, 10))}</dd></div>{/if}
				</dl>
				<p class="group-footer">Des modèles proches peuvent partager des fichiers : en supprimer un libère parfois moins que sa taille.</p>

				<form method="POST" action="?/updateModel" class="group" use:enhance={submit({ onSuccess: () => (manageOpen = false) })}>
					<input type="hidden" name="name" value={managed.name} />
					<div class="setting">
						<span class="setting-label">Dernière version</span>
						<button class="btn small secondary" type="submit" disabled={data.pull?.status === 'running'}>Mettre à jour</button>
					</div>
				</form>
				<p class="group-footer">Seules les parties modifiées sont téléchargées. Le modèle reste utilisable pendant ce temps.</p>

				<ConfirmButton
					action="?/deleteModel"
					fields={{ name: managed.name }}
					title={`Supprimer ${managed.name} ?`}
					message={deleteMessage(managed.name, managed.size)}
					confirmLabel="Supprimer"
					label="Supprimer le modèle"
					buttonClass="btn danger secondary block"
				/>
			</div>
		</Sheet>
	{/key}
{/if}

<style>
	.narrow { width: min(680px, calc(100% - 40px)); }
	.subtitle { display: flex; align-items: center; gap: 8px; }
	.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--warning); }
	.dot.ok { background: var(--success); }
	.notice { display: grid; gap: 4px; margin-bottom: 24px; }
	.notice.warning { border-color: color-mix(in srgb, var(--warning) 30%, transparent); background: var(--warning-soft); }
	.group-title { margin: 28px 14px 8px; color: var(--text-secondary); font-size: var(--text-footnote); font-weight: 600; letter-spacing: .01em; text-transform: uppercase; }
	.settings .group { background: var(--surface); box-shadow: var(--shadow-s); }
	.settings > .group-footer:last-child { margin-bottom: 0; }
	.dimmed .setting[inert] { opacity: .45; }
	.secondary { color: var(--text-secondary); }
	select { max-width: 60%; height: 34px; }
	.meta { color: var(--text-secondary); font-size: var(--text-footnote); }
	.split { display: flex; justify-content: space-between; gap: 12px; }
	.total { font-weight: 500; letter-spacing: 0; text-transform: none; }
	.model { width: 100%; min-height: 56px; border: 0; background: transparent; text-align: left; transition: background var(--duration-fast) ease; }
	.model:hover { background: var(--surface-secondary); }
	.model:focus-visible { outline-offset: -3px; }
	.copy { display: grid; flex: 1; gap: 1px; min-width: 0; overflow-wrap: anywhere; }
	.chevron { width: 15px; height: 15px; flex: 0 0 15px; fill: none; stroke: var(--text-tertiary); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
	.details { margin: 0; }
	.details dt { color: var(--text-secondary); }
	.details dd { margin: 0; text-align: right; }
	.pull-line { display: flex; justify-content: space-between; gap: 12px; }
	.pull-line form { margin: 0; }
	.versus { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
	.versus article { display: grid; align-content: start; gap: 8px; padding: 16px; }
	.versus h3 { font-size: var(--text-body); overflow-wrap: anywhere; }
	.versus p { font-size: 14px; }
	.versus .footnote { font-size: var(--text-footnote); }
	.pull input { flex: 1; height: 34px; background: transparent; }
	.pull-status { display: grid; gap: 6px; margin: 8px 14px 0; font-size: var(--text-footnote); }
	.meter { display: block; height: 6px; overflow: hidden; border-radius: 99px; background: var(--fill); }
	.meter span { display: block; height: 100%; background: var(--accent-action); transition: width var(--duration) var(--ease-out); }
	/* No byte count yet, or only checks left: a soft segment sliding back and forth. */
	.meter.indeterminate span { width: 30%; border-radius: 99px; opacity: .7; animation: slide 1.4s var(--ease-out) infinite alternate; }
	@keyframes slide { from { transform: translateX(-20%); } to { transform: translateX(253%); } }
	.ok { color: var(--success); }
	.warn { color: var(--warning); font-weight: 600; }
	.test-result { display: grid; gap: 4px; margin: 8px 0 0; padding: 12px 14px; border: 1px solid var(--material-border); border-radius: 12px; background: var(--surface); box-shadow: var(--shadow-s); }
	.test-result footer { color: var(--text-secondary); font-size: var(--text-caption); }
	code { font-size: .92em; }
	@media (max-width: 720px) {
		.narrow { width: calc(100% - 32px); }
		.versus { grid-template-columns: minmax(0, 1fr); }
	}
</style>
