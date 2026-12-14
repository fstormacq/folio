export type ToastItem = {
	id: number;
	message: string;
	tone: 'default' | 'error';
	action?: { label: string; run: () => void | Promise<void> };
};

let nextId = 1;
export const toasts = $state<ToastItem[]>([]);

export function dismissToast(id: number) {
	const index = toasts.findIndex((item) => item.id === id);
	if (index >= 0) toasts.splice(index, 1);
}

export function toast(message: string, options: { tone?: ToastItem['tone']; action?: ToastItem['action']; duration?: number } = {}) {
	const id = nextId++;
	toasts.push({ id, message, tone: options.tone ?? 'default', action: options.action });
	if (toasts.length > 3) toasts.splice(0, toasts.length - 3);
	setTimeout(() => dismissToast(id), options.duration ?? (options.action ? 6000 : 2600));
	return id;
}
