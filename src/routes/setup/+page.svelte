<script lang="ts">
	import FolioBrand from '$lib/components/FolioBrand.svelte';

	let { form }: { form?: { error?: string } | null } = $props();
</script>

<svelte:head><title>Folio · Première configuration</title></svelte:head>

<main class="auth-shell">
	<section class="auth-card" aria-labelledby="setup-title">
		<div class="auth-brand"><FolioBrand /></div>
		<h1 id="setup-title">Bienvenue</h1>
		<p class="lead">Crée le compte administrateur. Les comptes suivants seront gérés depuis l’application.</p>
		{#if form?.error}<p class="error-banner" role="alert">{form.error}</p>{/if}
		<form method="POST" class="stack">
			<label class="field">Nom de connexion<input name="username" minlength="3" maxlength="64" autocomplete="username" required /></label>
			<label class="field">Mot de passe<input name="password" type="password" minlength="8" maxlength="128" autocomplete="new-password" required /></label>
			<p class="hint">8 caractères minimum.</p>
			<button class="btn block" type="submit">Créer le compte administrateur</button>
		</form>
	</section>
</main>
