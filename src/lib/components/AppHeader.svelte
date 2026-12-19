<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import FolioBrand from './FolioBrand.svelte';
	import Menu from './Menu.svelte';
	import { submit } from '$lib/client/forms';

	type SemesterItem = { id: string; name: string; isArchived: boolean };
	let { user, semesters, activeSemesterId }: {
		user: { username: string; isAdmin: boolean };
		semesters: SemesterItem[];
		activeSemesterId: string | null;
	} = $props();

	const visible = $derived(semesters.filter((semester) => !semester.isArchived || semester.id === activeSemesterId));
	const active = $derived(semesters.find((semester) => semester.id === activeSemesterId));
	const path = $derived(page.url.pathname);
	const links = $derived([
		{ href: '/', label: 'Aujourd’hui', current: path === '/' || path.startsWith('/cours') },
		{ href: '/examens', label: 'Examens', current: path.startsWith('/examens') },
		{ href: '/quadrimestres', label: 'Quadrimestres', current: path.startsWith('/quadrimestres') },
		...(user.isAdmin ? [{ href: '/admin/users', label: 'Comptes', current: path.startsWith('/admin/users') }, { href: '/admin/ia', label: 'IA', current: path.startsWith('/admin/ia') }] : [])
	]);
</script>

<header class="app-header">
	<div class="inner">
		<FolioBrand />
		<nav class="nav" aria-label="Navigation principale">
			{#each links as link (link.href)}
				<a href={link.href} aria-current={link.current ? 'page' : undefined}>{link.label}</a>
			{/each}
		</nav>
		<div class="actions">
			{#if semesters.length > 0}
				<Menu label="Changer de quadrimestre">
					{#snippet trigger()}
						<span class="semester-name">{active?.name ?? 'Quadrimestre'}</span>
						<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
					{/snippet}
					{#snippet children(close)}
						<p class="menu-label">Quadrimestre affiché</p>
						{#each visible as semester (semester.id)}
							<form method="POST" action="/quadrimestres?/selectSemester" use:enhance={submit({ announce: false, onSuccess: close })}>
								<input type="hidden" name="semesterId" value={semester.id} />
								<button class="menu-item" role="menuitemradio" aria-checked={semester.id === activeSemesterId} type="submit">
									<span class="check" aria-hidden="true">{semester.id === activeSemesterId ? '✓' : ''}</span>{semester.name}
								</button>
							</form>
						{/each}
						<div class="menu-sep"></div>
						<a class="menu-item" role="menuitem" href="/quadrimestres" onclick={close}><span class="check"></span>Gérer les quadrimestres…</a>
					{/snippet}
				</Menu>
			{/if}
			<Menu label="Compte">
				{#snippet trigger()}
					<span class="avatar" aria-hidden="true">{user.username.slice(0, 1).toUpperCase()}</span>
				{/snippet}
				{#snippet children(close)}
					<p class="menu-label">Connecté en tant que {user.username}</p>
					{#if user.isAdmin}<a class="menu-item" role="menuitem" href="/admin/users" onclick={close}>Gérer les comptes</a><a class="menu-item" role="menuitem" href="/admin/ia" onclick={close}>Réglages IA</a>{/if}
					<form method="POST" action="/logout">
						<button class="menu-item danger" role="menuitem" type="submit">Se déconnecter</button>
					</form>
				{/snippet}
			</Menu>
		</div>
	</div>
</header>

<style>
	.app-header { view-transition-name: app-header; position: sticky; z-index: 40; top: 0; border-bottom: 1px solid var(--material-border); background: var(--material); backdrop-filter: saturate(180%) blur(20px); -webkit-backdrop-filter: saturate(180%) blur(20px); padding-top: env(safe-area-inset-top); }
	.inner { display: flex; align-items: center; gap: 16px; width: min(1080px, calc(100% - 40px)); min-height: 60px; margin: 0 auto; }
	.inner :global(.brand-logo-light), .inner :global(.brand-logo-dark) { width: 96px; height: 36px; }
	.nav { display: flex; gap: 2px; margin-left: 8px; }
	.nav a { padding: 7px 13px; border-radius: 999px; color: var(--text-secondary); font-size: var(--text-footnote); font-weight: 600; text-decoration: none; transition: background var(--duration-fast) ease, color var(--duration-fast) ease; }
	.nav a:hover { color: var(--text); background: var(--fill); }
	.nav a[aria-current="page"] { color: var(--text); background: var(--fill); }
	.actions { display: flex; align-items: center; gap: 2px; margin-left: auto; }
	.semester-name { overflow: hidden; font-size: var(--text-footnote); text-overflow: ellipsis; white-space: nowrap; }
	.chevron { width: 16px; height: 16px; flex: 0 0 16px; fill: none; stroke: var(--text-secondary); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
	.avatar { display: grid; width: 30px; height: 30px; place-items: center; border-radius: 50%; color: var(--accent-on); background: linear-gradient(140deg, #8e7ad0, #604997); font-size: 13px; font-weight: 700; }
	:global(.menu-item.danger) { color: var(--danger) !important; }
	@media (max-width: 720px) {
		.inner { width: calc(100% - 24px); min-height: 52px; gap: 6px; }
		.nav { display: none; }
		.inner :global(.brand-logo-light), .inner :global(.brand-logo-dark) { width: 80px; height: 30px; }
		.semester-name { max-width: 34vw; }
	}
</style>
