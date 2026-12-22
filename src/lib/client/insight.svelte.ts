import type { Insight } from '$lib/types';

/**
 * Reads a text of the local model. A cached one comes with the page; a missing one is requested
 * from `url` once the page is displayed. A result is tied to its key, so an outdated text never shows.
 */
export function insightText<T>(source: () => Insight<T> | undefined, url: () => string) {
	let written = $state.raw<{ key: string; value: T | null } | null>(null);
	const current = $derived(source() ?? null);
	const key = $derived(current?.state === 'pending' ? current.key : null);
	const endpoint = $derived(url());

	$effect(() => {
		if (key === null) return;
		const wanted = key;
		const controller = new AbortController();
		const finish = (value: T | null) => {
			if (!controller.signal.aborted) written = { key: wanted, value };
		};
		fetch(endpoint, { method: 'POST', signal: controller.signal })
			.then((response) => (response.ok ? (response.json() as Promise<T | null>) : null))
			.then(finish, () => finish(null));
		return () => controller.abort();
	});

	return {
		get value(): T | null {
			if (current?.state === 'ready') return current.value;
			return key !== null && written?.key === key ? written.value : null;
		},
		/** True for a freshly written text, false for a cached one. */
		get live(): boolean {
			return key !== null;
		},
		get pending(): boolean {
			return key !== null && written?.key !== key;
		}
	};
}
