<script lang="ts">
	import { enhance } from '$app/forms';
	import Sheet from '$lib/components/Sheet.svelte';
	import ConfirmButton from '$lib/components/ConfirmButton.svelte';
	import { submit } from '$lib/client/forms';
	import { formatLongDate, plural } from '$lib/format';

	type Account = { id: string; username: string; role: 'admin' | 'user'; isActive: boolean; createdAt: string };
	let { data }: { data: { currentUserId: string; accounts: Account[] } } = $props();

	const roleLabels = { admin: 'Administrateur', user: 'Utilisateur' } as const;
	const monthYear = new Intl.DateTimeFormat('fr-BE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
	const since = (createdAt: string) => monthYear.format(new Date(createdAt));
	const activeCount = $derived(data.accounts.filter((account) => account.isActive).length);

	let createOpen = $state(false);
	let manageId = $state<string | null>(null);
	let manageOpen = $state(false);
	const managed = $derived(data.accounts.find((account) => account.id === manageId) ?? null);
	const isSelf = $derived(managed?.id === data.currentUserId);

	function manage(id: string) {
		manageId = id;
		manageOpen = true;
	}

	/** Submits the enclosing form as soon as a control changes: no "Save" button for settings. */
	function autoSubmit(event: Event) {
		(event.currentTarget as HTMLInputElement).form?.requestSubmit();
	}
</script>

<svelte:head><title>Comptes · Folio</title></svelte:head>

<main class="page narrow">
	<header class="page-title title-row">
		<div>
			<h1>Comptes</h1>
			<p class="subtitle">{plural(data.accounts.length, 'compte')}, dont {plural(activeCount, 'actif')}</p>
		</div>
		<button class="btn" type="button" onclick={() => (createOpen = true)}>Nouveau compte</button>
	</header>

	<section aria-label="Comptes de cette installation">
		<ul class="group accounts">
			{#each data.accounts as account (account.id)}
				<li>
					<button type="button" class="account" class:inactive={!account.isActive} onclick={() => manage(account.id)}>
						<span class="avatar" aria-hidden="true">{account.username.slice(0, 1).toUpperCase()}</span>
						<span class="copy">
							<span class="name">
								{account.username}
								{#if account.id === data.currentUserId}<span class="pill accent">Vous</span>{/if}
								{#if !account.isActive}<span class="pill warning">Désactivé</span>{/if}
							</span>
							<span class="detail">{roleLabels[account.role]}, depuis {since(account.createdAt)}</span>
						</span>
						<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
					</button>
				</li>
			{/each}
		</ul>
		<p class="group-footer">Chaque compte a ses propres quadrimestres, cours et chapitres. L’administration ne donne pas accès aux données des autres comptes.</p>
	</section>
</main>

{#if createOpen}
	<Sheet bind:open={createOpen} title="Nouveau compte" subtitle="Communique le mot de passe initial à la personne : il ne sera plus affiché.">
		<form method="POST" action="?/createUser" use:enhance={submit({ onSuccess: () => (createOpen = false) })} class="stack">
			<label class="field">Nom de connexion<input name="username" minlength="3" maxlength="64" autocomplete="off" autocapitalize="none" spellcheck="false" required /></label>
			<label class="field">Mot de passe initial<input name="password" type="password" minlength="8" maxlength="128" autocomplete="new-password" required /><span class="hint">8 caractères minimum.</span></label>
			<fieldset class="field role-field">
				<legend>Rôle</legend>
				<div class="segmented">
					<label><input type="radio" name="role" value="user" checked /><span>Utilisateur</span></label>
					<label><input type="radio" name="role" value="admin" /><span>Administrateur</span></label>
				</div>
			</fieldset>
			<div class="form-actions sticky"><button class="btn" type="submit">Créer le compte</button></div>
		</form>
	</Sheet>
{/if}

{#if managed}
	{#key managed.id}
		<Sheet bind:open={manageOpen} title={managed.username} subtitle={isSelf ? 'Ton compte' : `Créé le ${formatLongDate(managed.createdAt.slice(0, 10))}`}>
			<div class="settings">
				<div class="group">
					<form method="POST" action="?/setRole" use:enhance={submit()} class="setting">
						<input type="hidden" name="userId" value={managed.id} />
						<span class="setting-label">Rôle</span>
						<div class="segmented compact" role="radiogroup" aria-label="Rôle">
							{#each ['user', 'admin'] as const as role (role)}
								<label><input type="radio" name="role" value={role} checked={managed.role === role} disabled={isSelf} onchange={autoSubmit} /><span>{roleLabels[role]}</span></label>
							{/each}
						</div>
					</form>
					<form method="POST" action="?/setActive" use:enhance={submit()} class="setting">
						<input type="hidden" name="userId" value={managed.id} />
						<input type="hidden" name="active" value={managed.isActive ? 'false' : 'true'} />
						<label class="setting-label" for="account-active">Peut se connecter</label>
						<input id="account-active" class="switch" type="checkbox" role="switch" checked={managed.isActive} disabled={isSelf} onchange={autoSubmit} />
					</form>
				</div>
				<p class="group-footer">
					{#if isSelf}Tu ne peux ni retirer ton rôle d’administrateur ni désactiver ton propre compte.
					{:else}Un compte désactivé est déconnecté immédiatement ; ses données sont conservées.{/if}
				</p>

				<form method="POST" action="?/resetPassword" use:enhance={submit()} class="group password">
					<input type="hidden" name="userId" value={managed.id} />
					<label class="sr-only" for="new-password">Nouveau mot de passe</label>
					<input id="new-password" name="password" type="password" minlength="8" maxlength="128" autocomplete="new-password" placeholder="Nouveau mot de passe" required />
					<button class="btn small secondary" type="submit">Réinitialiser</button>
				</form>
				<p class="group-footer">Toutes les sessions ouvertes de ce compte seront fermées.</p>

				{#if !isSelf}
					<div class="danger">
						<ConfirmButton
							action="?/deleteUser"
							fields={{ userId: managed.id }}
							title={`Supprimer le compte ${managed.username} ?`}
							message="Le compte et toutes ses données (quadrimestres, cours, chapitres, notes) seront définitivement supprimés. Pour seulement bloquer l’accès, désactive plutôt le compte."
							confirmLabel="Supprimer définitivement"
							label="Supprimer le compte"
							buttonClass="btn danger secondary block"
						/>
					</div>
				{/if}
			</div>
		</Sheet>
	{/key}
{/if}

<style>
	.narrow { width: min(680px, calc(100% - 40px)); }
	.title-row { display: flex; justify-content: space-between; align-items: end; gap: 16px; }

	.accounts { margin: 0; padding: 0; list-style: none; }
	.account { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; padding: 10px 14px; border: 0; color: inherit; background: transparent; text-align: left; transition: background var(--duration-fast) ease; }
	.account:hover { background: var(--surface-secondary); }
	.account:focus-visible { outline-offset: -3px; }
	.avatar { display: grid; width: 38px; height: 38px; flex: 0 0 38px; place-items: center; border-radius: 50%; color: #fff; background: linear-gradient(145deg, #9a87dc, #604997); font-size: 15px; font-weight: 650; }
	.inactive .avatar { background: var(--fill-strong); color: var(--text-secondary); }
	.copy { display: grid; flex: 1; gap: 1px; min-width: 0; }
	.name { display: flex; align-items: center; gap: 8px; font-weight: 600; }
	.inactive .name { color: var(--text-secondary); }
	.detail { overflow: hidden; color: var(--text-secondary); font-size: var(--text-footnote); text-overflow: ellipsis; white-space: nowrap; }
	.chevron { width: 15px; height: 15px; flex: 0 0 15px; fill: none; stroke: var(--text-tertiary); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
	.group-footer { margin: 8px 14px 0; color: var(--text-secondary); font-size: var(--text-caption); line-height: 1.45; }

	.role-field { margin: 0; padding: 0; border: 0; }
	.role-field legend { margin-bottom: 5px; padding: 0; }
	.segmented { display: grid; grid-auto-columns: 1fr; grid-auto-flow: column; padding: 2px; border-radius: 9px; background: var(--fill); }
	.segmented label { position: relative; display: grid; }
	.segmented input { position: absolute; opacity: 0; pointer-events: none; }
	.segmented span { display: grid; min-height: 32px; place-items: center; padding: 0 12px; border-radius: 7px; color: var(--text-secondary); font-size: var(--text-footnote); font-weight: 600; cursor: pointer; transition: background var(--duration-fast) ease, color var(--duration-fast) ease; }
	.segmented input:checked + span { color: var(--text); background: var(--segment-active); box-shadow: var(--shadow-s); }
	.segmented input:focus-visible + span { outline: 3px solid var(--focus); }
	.segmented input:disabled + span { cursor: default; opacity: .6; }
	.segmented.compact span { min-height: 28px; padding: 0 10px; }

	.settings { display: grid; }
	.settings .group { border-radius: 12px; box-shadow: none; background: var(--surface-secondary); }
	.settings .group-footer { margin: 6px 12px 22px; }
	.setting { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 48px; margin: 0; padding: 6px 12px 6px 14px; }
	.setting-label { font-size: var(--text-body); }

	/* iOS-style switch on a native checkbox: keyboard and screen readers keep working. */
	.switch { -webkit-appearance: none; appearance: none; position: relative; width: 46px; height: 28px; flex: 0 0 46px; padding: 0; border: 0; border-radius: 999px; background: var(--fill-strong); cursor: pointer; transition: background var(--duration) var(--ease-out); }
	.switch::before { content: ""; position: absolute; top: 2px; left: 2px; width: 24px; height: 24px; border-radius: 50%; background: #fff; box-shadow: 0 2px 4px rgb(0 0 0 / 18%), 0 0 0 .5px rgb(0 0 0 / 4%); transition: transform var(--duration) var(--ease-spring); }
	.switch:checked { background: var(--success); }
	.switch:checked::before { transform: translateX(18px); }
	.switch:hover { background: var(--fill-strong); }
	.switch:checked:hover { background: var(--success); }
	.switch:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
	.switch:disabled { cursor: default; opacity: .5; }

	.password.group > * + * { box-shadow: none; }
	.danger { margin-top: 4px; }
	.password { display: flex; align-items: center; gap: 8px; margin: 0; padding: 6px 6px 6px 4px; }
	.password input { flex: 1; height: 36px; background: transparent; }
	.password input:focus { background: var(--surface); }

	@media (max-width: 720px) {
		.narrow { width: calc(100% - 32px); }
		.title-row { align-items: center; }
	}
	@media (forced-colors: active) { .switch { border: 1px solid CanvasText; } .switch:checked { background: Highlight; } }
</style>
