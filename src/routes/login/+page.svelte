<script lang="ts">
	import FolioBrand from '$lib/components/FolioBrand.svelte';

	let { form }: { form?: { error?: string } | null } = $props();
</script>

<svelte:head><title>Folio · Connexion</title></svelte:head>

<main class="auth-shell">
	<section class="auth-card" aria-labelledby="login-title">
		<div class="auth-brand"><FolioBrand /></div>
		<h1 id="login-title">Connexion</h1>
		<p class="lead">Retrouve tes quadrimestres et ta progression.</p>
		{#if form?.error}<p class="error-banner" role="alert">{form.error}</p>{/if}
		<form method="POST" class="stack">
			<label class="field">Nom de connexion<input name="username" autocomplete="username" required /></label>
			<label class="field">Mot de passe<input name="password" type="password" autocomplete="current-password" required /></label>
			<button class="btn block" type="submit">Se connecter</button>
		</form>
	</section>
</main>
