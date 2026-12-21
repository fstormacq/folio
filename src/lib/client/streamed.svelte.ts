/**
 * Reads a load value that is either ready (a cache hit, rendered on the server) or a streamed
 * promise (rendered once it resolves). The last resolved value is tied to its promise, so a
 * new load never shows an outdated text.
 */
export function streamed<T>(source: () => T | Promise<T | null> | null | undefined) {
	let resolved = $state.raw<{ src: unknown; value: T | null } | null>(null);

	$effect(() => {
		const src = source();
		if (!(src instanceof Promise)) return;
		src.then((value) => { resolved = { src, value }; }, () => { resolved = { src, value: null }; });
	});

	return {
		get value(): T | null {
			const src = source();
			if (src instanceof Promise) return resolved?.src === src ? resolved.value : null;
			return (src ?? null) as T | null;
		},
		/** True when the source is a promise (freshly generated text), false for a cache hit. */
		get live(): boolean {
			return source() instanceof Promise;
		},
		get pending(): boolean {
			const src = source();
			return src instanceof Promise && resolved?.src !== src;
		}
	};
}
