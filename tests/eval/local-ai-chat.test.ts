/**
 * Spike of issue #5: would a local model answer questions about the courses fast and right enough?
 * Fictional data, skipped by `npm test`. Results and method: local-ai-chat.md. Run:
 * AI_EVAL=qwen3.5:2b-q4_K_M OLLAMA_URL=http://localhost:11434 npx vitest run tests/eval/local-ai-chat.test.ts
 * AI_EVAL_PART  parts to run, comma separated (default "quality,reword,speed"; "control" is quality at temperature 0)
 * AI_EVAL_RUNS  answers per question, and measures per state of the model (default 3)
 * AI_EVAL_LOG   file that receives every answer and measure, one JSON object per line
 * FOLIO_URL     a running Folio, whose response time is measured during the generations
 */
import { appendFileSync } from 'node:fs';
import { cpus, loadavg, platform, totalmem } from 'node:os';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { chatSystem, sandboxViews, type SemesterKey, type View } from './chat-data';
import { loadedModel, otherModels, probeLatency, startProbe, streamChat, swapState, unload, type ChatMessage } from './chat-ollama';
import { flags, questions, verifyFacts, type Question } from './chat-questions';

const MODEL = process.env.AI_EVAL ?? '';
const URL = process.env.OLLAMA_URL?.replace(/\/+$/, '') ?? '';
const RUNS = Number(process.env.AI_EVAL_RUNS ?? 3);
const PARTS = (process.env.AI_EVAL_PART ?? 'quality,reword,speed').split(',');

/** Set explicitly: a longer prompt would be cut without a word, and the loss would look like an error of the model. */
const CONTEXT = 4096;
const MAX_REPLY = 250;
/** Those of `chatJson`; the rest (presence_penalty…) comes from the model, as in the app. */
const APP_OPTIONS = { num_ctx: CONTEXT, num_predict: MAX_REPLY, temperature: 0.4 };
const CONTROL_OPTIONS = { ...APP_OPTIONS, temperature: 0, presence_penalty: 0 };

/** Above this, the machine was swapping during a generation: its speed says nothing about the model. */
const MAX_SWAP_MB = 10;

const log = (record: Record<string, unknown>) => {
	if (process.env.AI_EVAL_LOG) appendFileSync(process.env.AI_EVAL_LOG, `${JSON.stringify({ model: MODEL, ...record })}\n`);
};
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

type Turn = { question: string; answer: string };
const messagesFor = (view: View, question: Question, previous?: Turn): ChatMessage[] => [
	{ role: 'system', content: chatSystem(view) },
	...(previous ? [{ role: 'user' as const, content: previous.question }, { role: 'assistant' as const, content: previous.answer }] : []),
	{ role: 'user', content: question.ask }
];
/** Changes the start of the prompt, so that Ollama has to read all of it again. */
const uncached = (messages: ChatMessage[]): ChatMessage[] => messages.map((message, index) => (index ? message : { ...message, content: `[${crypto.randomUUID().slice(0, 8)}]\n${message.content}` }));

const rewordMessages = (text: string): ChatMessage[] => [
	{ role: 'system', content: 'Tu reformules un message destiné à un·e étudiant·e, en français, en le tutoyant. Garde tous les faits, tous les noms, tous les chiffres et toutes les dates, sans rien ajouter. Réponds en 3 phrases maximum, sans liste ni mise en forme.' },
	{ role: 'user', content: text }
];

let views: Record<SemesterKey, View>;
let close = () => {};

const onlyModel = async () => {
	const others = await otherModels(URL, MODEL);
	if (others.length) throw new Error(`Autre modèle en mémoire : ${others.join(', ')}. Décharge-le avant de lancer le banc.`);
};

describe.skipIf(!MODEL || !URL)(`chat sur les cours avec ${MODEL}`, () => {
	beforeAll(async () => {
		await onlyModel();
		({ views, close } = await sandboxViews());
		// The reference first: judging the model on outdated facts would be meaningless.
		const wrong = verifyFacts(views);
		for (const question of questions) {
			if (!question.preset) continue;
			const view = views[question.semester];
			const answer = question.preset(view);
			log({ part: 'rules', id: question.id, ask: question.ask, answer });
			wrong.push(...flags(question, answer, chatSystem(view)).map((flag) => `règles, ${question.id} : ${flag}`));
		}
		if (wrong.length) throw new Error(`Faits de référence à revoir :\n${wrong.join('\n')}`);

		for (const question of questions) {
			const messages = uncached(messagesFor(views[question.semester], question));
			const { promptTokens } = await streamChat({ url: URL, model: MODEL, messages, options: { ...APP_OPTIONS, num_predict: 1 } });
			// A second turn also holds the first question and its answer.
			const needed = (promptTokens ?? Infinity) + MAX_REPLY + (question.after ? MAX_REPLY + 50 : 0);
			log({ part: 'size', id: question.id, promptTokens, needed, context: CONTEXT });
			if (needed > CONTEXT) throw new Error(`${question.id} : ${needed} tokens possibles pour un contexte de ${CONTEXT}.`);
		}
	}, 1_800_000);
	// The memory of the server grows with every new prompt: unloading gives it back. Nothing is kept from one answer
	// to the next anyway, each request holds its whole conversation and its seed.
	afterEach(() => unload(URL, MODEL), 60_000);
	// Also runs when a test or the checks above fail: the model must not stay in memory.
	afterAll(async () => {
		close();
		await unload(URL, MODEL);
	}, 60_000);

	const ask = async (part: string, question: Question, run: number, messages: ChatMessage[], source: string, options: Record<string, number>) => {
		const reply = await streamChat({ url: URL, model: MODEL, messages, options: { ...options, seed: run + 1 } });
		const found = flags(question, reply.text, source);
		if (reply.doneReason === 'length') found.push('réponse coupée');
		if ((reply.promptTokens ?? 0) + (reply.replyTokens ?? 0) > CONTEXT) found.push('contexte dépassé');
		log({ part, id: question.id, run: run + 1, ask: question.ask, answer: reply.text, flags: found, promptTokens: reply.promptTokens, replyTokens: reply.replyTokens, ttftMs: reply.ttftMs, totalMs: reply.totalMs });
		console.log(`[${part}] ${question.id} #${run + 1} ${question.ask}\n  → ${reply.text.replaceAll('\n', '\n    ')}${found.length ? `\n  ! ${found.join(' ; ')}` : ''}`);
		return reply.text;
	};

	/** Never fails on a wrong answer: the flags guide a reading, they do not replace it. */
	for (const [part, runs, options] of [['quality', RUNS, APP_OPTIONS], ['control', 1, CONTROL_OPTIONS]] as const) {
		describe.skipIf(!PARTS.includes(part))(part, () => {
			for (let run = 0; run < runs; run++) {
				it(`essai ${run + 1}`, { timeout: 3_600_000 }, async () => {
					const answers = new Map<string, Turn>();
					for (const question of questions) {
						const previous = question.after ? answers.get(question.after) : undefined;
						const messages = messagesFor(views[question.semester], question, previous);
						const answer = await ask(part, question, run, messages, messages[0].content, options);
						answers.set(question.id, { question: question.ask, answer });
					}
				});
			}
		});
	}

	it.skipIf(!PARTS.includes('reword'))('réponses des règles reformulées', { timeout: 3_600_000 }, async () => {
		for (const question of questions) {
			if (!question.preset) continue;
			const text = question.preset(views[question.semester]);
			for (let run = 0; run < RUNS; run++) await ask('reword', question, run, rewordMessages(text), text, APP_OPTIONS);
		}
	});

	it.skipIf(!PARTS.includes('speed'))('vitesse et mémoire', { timeout: 7_200_000 }, async () => {
		await onlyModel();
		const folio = process.env.FOLIO_URL?.replace(/\/+$/, '');
		const pages = folio ? [`${folio}/healthz`, `${folio}/login`] : [];
		log({ part: 'machine', cpu: cpus()[0]?.model, cores: cpus().length, memoryGb: Math.round(totalmem() / 2 ** 30), platform: platform(), load: loadavg(), swap: await swapState() });
		if (folio) {
			const atRest = probeLatency(pages);
			await new Promise((done) => setTimeout(done, 10_000));
			const latency = await atRest.stop();
			log({ part: 'folio', state: 'repos', latency });
			console.log('[folio] au repos', latency);
		}
		const asked = questions.filter((question) => question.semester === 'blocus' && !question.after);
		for (const device of ['cpu', 'default'] as const) {
			const options = { ...APP_OPTIONS, ...(device === 'cpu' ? { num_gpu: 0 } : {}) };
			// "cold": model unloaded, though its file is probably still in the disk cache. "new": loaded, prompt never
			// seen. "next": another question on a prompt already read, as in a conversation.
			for (const state of ['cold', 'new', 'next'] as const) {
				const conversation = uncached(messagesFor(views.blocus, asked[0]));
				if (state === 'next') await streamChat({ url: URL, model: MODEL, messages: conversation, options: { ...options, num_predict: 1 } });
				let swapped = 0;
				const samples: { ttft: number; rate: number; total: number }[] = [];
				for (let run = 0; run < RUNS; run++) {
					if (state === 'cold') await unload(URL, MODEL);
					const messages = messagesFor(views.blocus, asked[1 + (run % (asked.length - 1))]);
					if (state === 'next') messages[0] = conversation[0];
					const swapBefore = await swapState();
					const probe = startProbe();
					const latency = folio ? probeLatency(pages) : null;
					const reply = await streamChat({ url: URL, model: MODEL, messages: state === 'next' ? messages : uncached(messages), options });
					const [usage, folioLatency, loaded] = [await probe.stop(), await latency?.stop(), await loadedModel(URL, MODEL)];
					const swapAfter = await swapState();
					const swapMb = swapBefore && swapAfter ? swapAfter.movedMb - swapBefore.movedMb : null;
					if (swapMb !== null && swapMb > MAX_SWAP_MB) swapped++;
					if (device === 'cpu') expect(loaded?.vramMb, 'le modèle devrait être entièrement sur le processeur').toBe(0);
					// No GPU here: the default is the same measure again.
					if (device === 'default' && loaded?.vramMb === 0) return;
					const rate = (reply.replyTokens ?? 0) / ((reply.replyMs ?? NaN) / 1000);
					samples.push({ ttft: reply.ttftMs ?? NaN, rate, total: reply.totalMs });
					log({ part: 'speed', device, state, run: run + 1, ...reply, rate, usage: usage ?? 'non mesuré', loaded, folioLatency, swapBefore, swapAfter, swapMb: swapMb ?? 'non mesuré', valid: swapMb === null ? 'swap inconnu' : swapMb <= MAX_SWAP_MB });
				}
				console.log(`[vitesse] ${device} ${state} : premier token ${seconds(median(samples.map((item) => item.ttft)))} (max ${seconds(Math.max(...samples.map((item) => item.ttft)))}), ${median(samples.map((item) => item.rate)).toFixed(1)} tokens/s, réponse complète ${seconds(median(samples.map((item) => item.total)))}${swapped ? ` ; NON VALABLE : la machine a swappé pendant ${swapped} mesure(s) sur ${RUNS}` : ''}`);
			}
		}
		log({ part: 'machine', load: loadavg(), swap: await swapState() });
	});
});
