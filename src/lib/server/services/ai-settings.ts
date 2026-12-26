import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '$lib/server/db';
import { appSettings } from '$lib/server/db/schema';

export type AiFeature = 'sessionMessages' | 'courseAnalysis' | 'dailyPlan';
export const aiFeatures: AiFeature[] = ['sessionMessages', 'courseAnalysis', 'dailyPlan'];

const featureSettings = z.object({ enabled: z.boolean().default(true), model: z.string().min(1).max(200).nullable().default(null) });
/** How long a model stays in RAM after a generation. */
export const keepAliveChoices = ['0', '1m', '5m', '30m'] as const;
export type KeepAlive = (typeof keepAliveChoices)[number];

const storedSettings = z.object({
	enabled: z.boolean().default(false),
	keepAlive: z.enum(keepAliveChoices).default('1m'),
	sessionMessages: featureSettings.default({ enabled: true, model: null }),
	courseAnalysis: featureSettings.default({ enabled: true, model: null }),
	// Off by default: the rules already give a good list (see tests/eval/daily-plan.test.ts).
	dailyPlan: featureSettings.default({ enabled: false, model: null })
});

export type AiSettings = z.infer<typeof storedSettings>;

const KEY = 'ai';
let cached: AiSettings | null = null;

/** Stored settings merged with defaults. A model of null means "use AI_MODEL". */
export function getAiSettings(): AiSettings {
	if (cached) return cached;
	const row = db.select().from(appSettings).where(eq(appSettings.key, KEY)).get();
	let value: unknown = {};
	try {
		value = row ? JSON.parse(row.valueJson) : {};
	} catch {
		value = {};
	}
	const parsed = storedSettings.safeParse(value);
	cached = parsed.success ? parsed.data : storedSettings.parse({});
	return cached;
}

export function saveAiSettings(settings: z.input<typeof storedSettings>) {
	const valueJson = JSON.stringify(storedSettings.parse(settings));
	const updatedAt = new Date().toISOString();
	db.insert(appSettings).values({ key: KEY, valueJson, updatedAt })
		.onConflictDoUpdate({ target: appSettings.key, set: { valueJson, updatedAt } }).run();
	cached = null;
}

export function defaultModel(): string | null {
	return process.env.AI_MODEL?.trim() || null;
}

/** The model a feature uses, or null when the feature is off (globally or by itself) or has no model. */
export function activeModel(feature: AiFeature, settings = getAiSettings()): string | null {
	if (!settings.enabled || !settings[feature].enabled) return null;
	return settings[feature].model ?? defaultModel();
}
