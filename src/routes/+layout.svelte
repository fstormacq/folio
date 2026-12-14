<script lang="ts">
	import './app.css';
	import { onNavigate } from '$app/navigation';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import TabBar from '$lib/components/TabBar.svelte';
	import Toasts from '$lib/components/Toasts.svelte';

	let { data, children } = $props();

	onNavigate((navigation) => {
		if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		if (navigation.from?.url.pathname === navigation.to?.url.pathname) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});
</script>

<svelte:head>
	<title>Folio</title>
</svelte:head>

{#if data.user}
	<AppHeader user={data.user} semesters={data.semesters} activeSemesterId={data.activeSemester?.id ?? null} />
	{@render children()}
	<TabBar isAdmin={data.user.isAdmin} />
{:else}
	{@render children()}
{/if}
<Toasts />
