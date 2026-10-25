<script lang="ts">
	import { onMount } from 'svelte';

	let dark = false;

	function setThemeColor(isDark: boolean) {
		document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#15141b' : '#F5F2FA');
	}

	onMount(() => {
		const media = window.matchMedia('(prefers-color-scheme: dark)');
		const syncTheme = () => {
			let saved: string | null = null;
			try {
				saved = localStorage.getItem('folio-theme');
			} catch {
				// Keep the system appearance when local storage is unavailable.
			}
			if (saved === 'light' || saved === 'dark') {
				document.documentElement.dataset.theme = saved;
				dark = saved === 'dark';
			} else {
				delete document.documentElement.dataset.theme;
				dark = media.matches;
			}
			setThemeColor(dark);
		};
		const onSystemChange = () => {
			try {
				if (localStorage.getItem('folio-theme')) return;
			} catch {
				// Follow the system preference when local storage is unavailable.
			}
			dark = media.matches;
			setThemeColor(dark);
		};

		syncTheme();
		media.addEventListener('change', onSystemChange);
		return () => media.removeEventListener('change', onSystemChange);
	});

	function toggleTheme() {
		dark = !dark;
		const theme = dark ? 'dark' : 'light';
		document.documentElement.dataset.theme = theme;
		setThemeColor(dark);
		try {
			localStorage.setItem('folio-theme', theme);
		} catch {
			// The current page still switches even if the choice cannot be saved.
		}
	}
</script>

<button
	type="button"
	class="theme-toggle"
	aria-label={dark ? 'Passer au thème clair' : 'Passer au thème sombre'}
	title={dark ? 'Thème clair' : 'Thème sombre'}
	aria-pressed={dark}
	onclick={toggleTheme}
>
	{#if dark}
		<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
			<circle cx="12" cy="12" r="4" />
			<path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
		</svg>
	{:else}
		<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
			<path d="M20.5 15.3A8.7 8.7 0 0 1 8.7 3.5 8.8 8.8 0 1 0 20.5 15.3Z" />
		</svg>
	{/if}
</button>
