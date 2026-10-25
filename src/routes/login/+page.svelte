<script lang="ts">
	import FolioBrand from '$lib/components/FolioBrand.svelte';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';

	export let form: { error?: string } | null = null;
</script>

<svelte:head><title>Folio · Connexion</title></svelte:head>

<main class="auth-shell">
	<section class="auth-card" aria-labelledby="login-title">
		<div class="auth-brand-row">
			<FolioBrand />
			<ThemeToggle />
		</div>
		<p class="eyebrow">Espace privé</p>
		<h1 id="login-title">Connexion</h1>
		<p class="muted">Connecte-toi pour retrouver tes quadrimestres et ta progression.</p>
		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
		<form method="POST" class="stack">
			<label>Nom de connexion<input name="username" autocomplete="username" required /></label>
			<label>Mot de passe<input name="password" type="password" autocomplete="current-password" required /></label>
			<button type="submit">Se connecter</button>
		</form>
	</section>
</main>
