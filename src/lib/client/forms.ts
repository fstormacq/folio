import { deserialize } from '$app/forms';
import { invalidateAll } from '$app/navigation';
import type { ActionResult, SubmitFunction } from '@sveltejs/kit';
import { toast } from './toast.svelte';

type Options = {
	/** Optimistic update. Returns a rollback, called if the server refuses. */
	optimistic?: (data: FormData) => void | (() => void);
	/** Reset the form after success (default true). */
	reset?: boolean;
	/** Show the server's success message as a toast (default true). */
	announce?: boolean;
	onSuccess?: (result: ActionResult) => void;
	/** Shows the error in place of the toast, which an open sheet covers. */
	onError?: (message: string) => void;
};

function errorOf(result: ActionResult) {
	if (result.type === 'failure') return (result.data as { error?: string } | undefined)?.error ?? 'Vérifie les champs saisis.';
	if (result.type === 'error') return 'Impossible d’enregistrer. Vérifie ta connexion et réessaie.';
	return null;
}

/** Progressive enhancement for every form: optimistic UI, toast feedback, background refresh. */
export function submit(options: Options = {}): SubmitFunction {
	return ({ formData }) => {
		const rollback = options.optimistic?.(formData);
		return async ({ result, update }) => {
			const error = errorOf(result);
			if (error) {
				if (typeof rollback === 'function') rollback();
				if (options.onError) options.onError(error);
				else toast(error, { tone: 'error' });
				await update({ reset: false });
				return;
			}
			const message = result.type === 'success' ? (result.data as { message?: string } | undefined)?.message : undefined;
			if (message && options.announce !== false) toast(message);
			await update({ reset: options.reset ?? true });
			options.onSuccess?.(result);
		};
	};
}

/** Posts to a form action of the current page without a form element (used by "Annuler"). */
export async function postAction(action: string, fields: Record<string, string>) {
	const body = new FormData();
	for (const [key, value] of Object.entries(fields)) body.append(key, value);
	const response = await fetch(`${location.pathname}?/${action}`, { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
	const result = deserialize(await response.text());
	const error = errorOf(result);
	if (error) toast(error, { tone: 'error' });
	await invalidateAll();
	return !error;
}
