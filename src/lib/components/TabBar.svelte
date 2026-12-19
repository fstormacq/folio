<script lang="ts">
	import { page } from '$app/state';

	let { isAdmin }: { isAdmin: boolean } = $props();
	const path = $derived(page.url.pathname);
	const tabs = $derived([
		{ href: '/', label: 'Aujourd’hui', icon: 'M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z', current: path === '/' || path.startsWith('/cours') },
		{ href: '/examens', label: 'Examens', icon: 'M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9.5 14.5l2 2 4-4', current: path.startsWith('/examens') },
		{ href: '/quadrimestres', label: 'Quadrimestres', icon: 'M5 6.5h14M5 6.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6.5M5 6.5V5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v1.5M9 3v3M15 3v3M8.5 11h2M13.5 11h2M8.5 15h2', current: path.startsWith('/quadrimestres') },
		...(isAdmin ? [{ href: '/admin/users', label: 'Comptes', icon: 'M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM5 20a7 7 0 0 1 14 0', current: path.startsWith('/admin/users') }, { href: '/admin/ia', label: 'IA', icon: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z', current: path.startsWith('/admin/ia') }] : [])
	]);
</script>

<nav class="tab-bar" aria-label="Navigation">
	{#each tabs as tab (tab.href)}
		<a href={tab.href} aria-current={tab.current ? 'page' : undefined}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d={tab.icon} /></svg>
			<span>{tab.label}</span>
		</a>
	{/each}
</nav>

<style>
	.tab-bar { display: none; }
	@media (max-width: 720px) {
		.tab-bar { view-transition-name: tab-bar; position: fixed; z-index: 40; right: 0; bottom: 0; left: 0; display: flex; justify-content: space-around; padding: 6px 8px calc(6px + env(safe-area-inset-bottom)); border-top: 1px solid var(--material-border); background: var(--material); backdrop-filter: saturate(180%) blur(20px); -webkit-backdrop-filter: saturate(180%) blur(20px); }
		a { display: grid; flex: 1; justify-items: center; gap: 2px; min-height: 48px; padding-top: 4px; color: var(--text-tertiary); font-size: 10.5px; font-weight: 600; text-decoration: none; }
		a[aria-current="page"] { color: var(--accent); }
		svg { width: 25px; height: 25px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
	}
</style>
