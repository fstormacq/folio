<script lang="ts">
	import FolioBrand from '$lib/components/FolioBrand.svelte';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';

	type Account = { id: string; username: string; role: 'admin' | 'user'; isActive: boolean; createdAt: string };
	type PageData = { currentUserId: string; accounts: Account[] };
	export let data: PageData;
	export let form: { error?: string } | null = null;
</script>

<svelte:head><title>Folio · Comptes</title></svelte:head>

<main class="app-shell">
	<header class="topbar">
		<FolioBrand />
		<div class="topbar-actions"><ThemeToggle /><a class="button secondary" href="/">Retour aux cours</a></div>
	</header>

	{#if form?.error}<p class="error page-error" role="alert">{form.error}</p>{/if}

	<section class="page-heading">
		<div>
			<p class="eyebrow">Administration</p>
			<h1>Comptes utilisateurs</h1>
			<p class="muted">Chaque compte dispose de ses propres quadrimestres, cours et chapitres.</p>
		</div>
	</section>

	<section class="create-panel surface" aria-labelledby="create-user-title">
		<div><p class="eyebrow">Nouvel accès</p><h2 id="create-user-title">Créer un compte</h2></div>
		<form method="POST" action="?/createUser" class="form-grid">
			<label>Nom de connexion<input name="username" minlength="3" maxlength="64" autocomplete="off" required /></label>
			<label>Mot de passe initial<input name="password" type="password" minlength="8" maxlength="128" autocomplete="new-password" required /></label>
			<label>Rôle<select name="role"><option value="user">Utilisateur</option><option value="admin">Administrateur</option></select></label>
			<div class="wide"><button type="submit">Créer le compte</button></div>
		</form>
		<p class="hint">Le mot de passe pourra être réinitialisé ici. Il ne sera pas affiché après création.</p>
	</section>

	<section class="account-section" aria-labelledby="accounts-title">
		<div class="section-heading"><div><p class="eyebrow">Accès à cette installation</p><h2 id="accounts-title">Comptes existants</h2></div><span class="count-pill">{data.accounts.length} comptes</span></div>
		<div class="account-list">
			{#each data.accounts as account (account.id)}
				<article class="account-card surface">
					<div class="account-heading">
						<div><h3>{account.username}{#if account.id === data.currentUserId}<span class="optional"> · vous</span>{/if}</h3><p class="muted">Créé le {account.createdAt.slice(0, 10)}</p></div>
						<span class:state-done={account.isActive} class:state-progress={!account.isActive} class="state-badge">{account.isActive ? 'Actif' : 'Désactivé'}</span>
					</div>
					<div class="account-actions">
						<form method="POST" action="?/setRole" class="account-action-form">
							<input type="hidden" name="userId" value={account.id} />
							<label>Rôle<select name="role" value={account.role}><option value="user">Utilisateur</option><option value="admin">Administrateur</option></select></label>
							<button class="button small secondary" type="submit">Enregistrer le rôle</button>
						</form>
						<form method="POST" action="?/setActive" class="account-action-form">
							<input type="hidden" name="userId" value={account.id} />
							<input type="hidden" name="active" value={account.isActive ? 'false' : 'true'} />
							<span class="action-label">Accès au compte</span>
							<button class="button small secondary" type="submit" disabled={account.id === data.currentUserId && account.isActive}>{account.isActive ? 'Désactiver' : 'Réactiver'}</button>
						</form>
						<form method="POST" action="?/resetPassword" class="account-action-form">
							<input type="hidden" name="userId" value={account.id} />
							<label>Nouveau mot de passe<input name="password" type="password" minlength="8" maxlength="128" autocomplete="new-password" required /></label>
							<button class="button small secondary" type="submit">Réinitialiser</button>
						</form>
					</div>
				</article>
			{/each}
		</div>
	</section>

	<p class="page-footer">Les comptes désactivés ne peuvent plus se connecter ; leurs données restent conservées.</p>
</main>
