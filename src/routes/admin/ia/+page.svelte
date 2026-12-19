<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { submit } from '$lib/client/forms';
	import { plural } from '$lib/format';
	import type { SubmitFunction } from '@sveltejs/kit';

	let { data, form } = $props();

	type Feature = 'sessionMessages' | 'courseAnalysis';
	const features: { key: Feature; label: string; hint: string }[] = [
		{ key: 'sessionMessages', label: 'Messages d’examens', hint: 'Message de session et conseil pour chaque examen à venir, sur la page Examens.' },
		{ key: 'courseAnalysis', label: 'Analyse des cours', hint: 'Résumé de l’avancement et prochaine étape, sur la page de chaque cours.' }
	];
	const suggestions = ['qwen2.5:3b', 'gemma3:4b', 'llama3.2:3b'];
	const keepAliveLabels = { '0': 'Aussitôt', '1m': '1 min', '5m': '5 min', '30m': '30 min' } as const;
	const timeFormat = new Intl.DateTimeFormat('fr-BE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

	const sizeFormat = new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 1 });
	const size = (bytes: number) => (bytes >= 1e9 ? `${sizeFormat.format(bytes / 1e9)} Go` : `${sizeFormat.format(bytes / 1e6)} Mo`);
	const normalize = (name: string) => (name.trim().toLowerCase().includes(':') ? name.trim().toLowerCase() : `${name.trim().toLowerCase()}:latest`);
	const installed = (name: string | null) => name !== null && name.trim() !== '' && data.models.some((model) => normalize(model.name) === normalize(name));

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
						<button class="btn small secondary" type="submit" formaction="?/testModel" name="feature" value={feature.key} disabled={testing !== null || !data.reachable}>{testing === feature.key ? 'Rédaction…' : 'Tester'}</button>
					</div>
				</div>
				{#if form?.test?.feature === feature.key}
					<blockquote class="test-result">
						<p>{form.test.text}</p>
						<footer>{form.test.model}, {sizeFormat.format(form.test.seconds)} s</footer>
					</blockquote>
				{/if}
				<p class="group-footer">{feature.hint}{#if (current.model ?? data.defaultModel) && !installed(current.model ?? data.defaultModel) && data.reachable} <strong class="warn">Le modèle {current.model ?? data.defaultModel} n’est pas installé.</strong>{/if}</p>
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

		<h2 class="group-title">Modèles installés</h2>
		<div class="settings">
			<div class="group">
				{#each data.models as model (model.name)}
					<div class="setting model">
						<span class="setting-label">{model.name}</span>
						<span class="meta">{size(model.size)}</span>
					</div>
				{:else}
					<div class="setting"><span class="setting-label secondary">{data.reachable ? 'Aucun modèle installé.' : 'Liste indisponible.'}</span></div>
				{/each}
				<form method="POST" action="?/pullModel" class="setting pull" use:enhance={submit({ onSuccess: () => (pullName = '') })}>
					<label class="sr-only" for="pull-name">Nom du modèle à télécharger</label>
					<input id="pull-name" name="name" bind:value={pullName} placeholder="Nom du modèle, par ex. qwen2.5:3b" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="200" required />
					<button class="btn small" type="submit" disabled={!pullName.trim() || pullBlocked !== null || data.pull?.status === 'running' || !data.reachable}>{pullBlocked ?? 'Télécharger'}</button>
				</form>
			</div>
			{#if data.pull}
				<div class="pull-status" role="status">
					{#if data.pull.status === 'running'}
						<span>Téléchargement de {data.pull.name}{pullPercent !== null ? ` : ${pullPercent} %` : '…'}</span>
						<span class="meter"><span style={`width: ${pullPercent ?? 4}%`}></span></span>
					{:else if data.pull.status === 'done'}
						<span class="ok">{data.pull.name} est installé.</span>
					{:else}
						<span class="warn">Échec du téléchargement de {data.pull.name} : {data.pull.error}</span>
					{/if}
				</div>
			{/if}
			<p class="group-footer">
				Suggestions :
				{#each suggestions as name, index (name)}<button type="button" class="link" onclick={() => (pullName = name)}>{name}</button>{installed(name) ? ' (installé)' : ''}{index < suggestions.length - 1 ? ', ' : ''}{/each}.
				Un modèle de 3 à 4 milliards de paramètres occupe 2 à 3 Go et tourne sans carte graphique.
			</p>
		</div>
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
	.pull input { flex: 1; height: 34px; background: transparent; }
	.pull-status { display: grid; gap: 6px; margin: 8px 14px 0; font-size: var(--text-footnote); }
	.meter { display: block; height: 6px; overflow: hidden; border-radius: 99px; background: var(--fill); }
	.meter span { display: block; height: 100%; background: var(--accent-action); transition: width var(--duration) var(--ease-out); }
	.ok { color: var(--success); }
	.warn { color: var(--warning); font-weight: 600; }
	.test-result { display: grid; gap: 4px; margin: 8px 0 0; padding: 12px 14px; border-left: 3px solid var(--accent); border-radius: 10px; background: var(--accent-soft); }
	.test-result footer { color: var(--text-secondary); font-size: var(--text-caption); }
	code { font-size: .92em; }
	@media (max-width: 720px) { .narrow { width: calc(100% - 32px); } }
</style>
