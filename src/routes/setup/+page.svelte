<script lang="ts">
	import FolioBrand from '$lib/components/FolioBrand.svelte';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';

	export let form: { error?: string } | null = null;
</script>

<svelte:head><title>Folio · Première configuration</title></svelte:head>

<main class="auth-shell">
	<section class="auth-card" aria-labelledby="setup-title">
		<div class="auth-brand-row">
			<FolioBrand />
			<ThemeToggle />
		</div>
		<p class="eyebrow">Configuration initiale</p>
		<h1 id="setup-title">Créer le compte administrateur</h1>
		<p class="muted">Le premier compte reçoit le rôle administrateur. Les comptes suivants seront gérés depuis l’application.</p>
		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
		<form method="POST" class="stack">
			<label>Nom de connexion<input name="username" minlength="3" maxlength="64" autocomplete="username" required /></label>
			<label>Mot de passe<input name="password" type="password" minlength="8" maxlength="128" autocomplete="new-password" required /></label>
			<p class="hint">8 caractères minimum.</p>
			<button type="submit">Créer le compte administrateur</button>
		</form>
	</section>
</main>
