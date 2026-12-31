// Measurement helpers for the local model bench (spike). Sizes are MiB, times are ms.
import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { text as readAll } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };
type ChatRequest = { url: string; model: string; messages: ChatMessage[]; options?: Record<string, unknown>; keepAlive?: string | number };
type ChatLine = {
	message?: { content?: string }; error?: string; done?: boolean; done_reason?: string; load_duration?: number;
	prompt_eval_count?: number; prompt_eval_duration?: number; eval_count?: number; eval_duration?: number;
};

const toMs = (ns: number | undefined) => (ns === undefined ? null : ns / 1e6);

// Not fetch: it gives up after 5 min without headers, which a cold load on a slow CPU may exceed.
function post(url: string, body: unknown, signal: AbortSignal) {
	const send = url.startsWith('https:') ? httpsRequest : httpRequest;
	return new Promise<IncomingMessage>((resolve, reject) => {
		send(url, { method: 'POST', headers: { 'content-type': 'application/json' }, signal }, resolve).on('error', reject).end(JSON.stringify(body));
	});
}

export async function streamChat({ url, model, messages, options, keepAlive = '10m' }: ChatRequest) {
	const body = { model, messages, options, keep_alive: keepAlive, stream: true, think: false };
	const started = performance.now();
	const response = await post(`${url}/api/chat`, body, AbortSignal.timeout(600_000));
	response.setEncoding('utf8'); // keeps characters split across chunks whole
	if (response.statusCode !== 200) throw new Error(`Ollama /api/chat ${response.statusCode}: ${await readAll(response)}`);

	let text = '';
	let ttftMs = null as number | null;
	let final = null as ChatLine | null;
	const read = (line: string) => {
		if (!line.trim()) return;
		const data: ChatLine = JSON.parse(line);
		if (data.error) throw new Error(`Ollama /api/chat: ${data.error}`);
		if (data.message?.content) {
			ttftMs ??= performance.now() - started;
			text += data.message.content;
		}
		if (data.done) final = data;
	};

	let buffer = '';
	for await (const chunk of response) {
		const lines = (buffer + chunk).split('\n');
		buffer = lines.pop()!;
		lines.forEach(read);
	}
	read(buffer);
	if (!final) throw new Error('Ollama /api/chat: stream ended before the final line');

	return {
		text, ttftMs, totalMs: performance.now() - started, loadMs: toMs(final.load_duration),
		promptTokens: final.prompt_eval_count ?? null, promptMs: toMs(final.prompt_eval_duration),
		replyTokens: final.eval_count ?? null, replyMs: toMs(final.eval_duration), doneReason: final.done_reason ?? null
	};
}

async function runningModels(url: string) {
	const response = await fetch(`${url}/api/ps`, { signal: AbortSignal.timeout(10_000) });
	if (!response.ok) throw new Error(`Ollama /api/ps ${response.status}`);
	return ((await response.json()) as { models: { name: string; size: number; size_vram: number; context_length?: number }[] }).models;
}
const fullName = (model: string) => (model.includes(':') ? model : `${model}:latest`);

// Two models at once made a 16 GB machine swap: the bench wants its model to be the only one.
export const otherModels = async (url: string, model: string) => (await runningModels(url)).map((m) => m.name).filter((name) => name !== fullName(model));

export async function loadedModel(url: string, model: string) {
	const found = (await runningModels(url)).find((m) => m.name === fullName(model));
	return found ? { sizeMb: found.size / 2 ** 20, vramMb: found.size_vram / 2 ** 20, contextLength: found.context_length ?? null } : null;
}

export async function unload(url: string, model: string) {
	const body = JSON.stringify({ model, keep_alive: 0 });
	const response = await fetch(`${url}/api/generate`, { method: 'POST', body, signal: AbortSignal.timeout(30_000) });
	if (!response.ok) throw new Error(`Ollama /api/generate ${response.status}: ${await response.text()}`);
	await response.arrayBuffer();
	const deadline = Date.now() + 30_000;
	while (await loadedModel(url, model)) {
		if (Date.now() > deadline) throw new Error(`${model} is still loaded after 30 s`);
		await sleep(200);
	}
}

// Swap in use, and everything moved to or from it since the machine started. Only the second one tells whether it
// is swapping now: pages swapped out long ago stay there without slowing anything down. Null when unknown.
export async function swapState() {
	try {
		if (process.platform === 'linux') {
			const [info, stat] = await Promise.all(['/proc/meminfo', '/proc/vmstat'].map((file) => readFile(file, 'utf8')));
			const kb = (name: string) => Number(info.match(new RegExp(`^${name}:\\s+(\\d+)`, 'm'))![1]);
			const pages = (name: string) => Number(stat.match(new RegExp(`^${name} (\\d+)`, 'm'))![1]);
			return { usedMb: (kb('SwapTotal') - kb('SwapFree')) / 1024, movedMb: ((pages('pswpin') + pages('pswpout')) * 4096) / 2 ** 20 };
		}
		const [usage, stat] = await Promise.all([promisify(execFile)('sysctl', ['-n', 'vm.swapusage']), promisify(execFile)('vm_stat')]);
		const pages = (name: string) => Number(stat.stdout.match(new RegExp(`${name}:\\s+(\\d+)`))![1]);
		const pageSize = Number(stat.stdout.match(/page size of (\d+)/)![1]);
		return { usedMb: Number(usage.stdout.match(/used = ([\d.]+)M/)![1]), movedMb: ((pages('Swapins') + pages('Swapouts')) * pageSize) / 2 ** 20 };
	} catch {
		return null;
	}
}

type Proc = { pid: number; ppid: number; rssKb: number; cpuSeconds: number; command: string };

// "M:SS.cc" (macOS) or "H:MM:SS": each colon is a factor of 60.
export const parseCpuTime = (value: string) => value.split(':').reduce((total, part) => total * 60 + Number(part), 0);

export function parsePs(output: string): Proc[] {
	return output.split('\n').flatMap((line) => {
		const match = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+([\d:.]+)\s+(.*)$/);
		if (!match) return [];
		const [, pid, ppid, rss, time, command] = match;
		return [{ pid: +pid, ppid: +ppid, rssKb: +rss, cpuSeconds: parseCpuTime(time), command }];
	});
}

export function parseProcStat(content: string) {
	// The name is in parentheses and may hold spaces or ')': fields start after the last one.
	const fields = content.slice(content.lastIndexOf(')') + 2).split(' ');
	return { pid: Number.parseInt(content, 10), ppid: Number(fields[1]), cpuSeconds: (Number(fields[11]) + Number(fields[12])) / 100 };
}

async function linuxProc(pid: string): Promise<Proc | null> {
	try {
		const [stat, status, cmdline] = await Promise.all(['stat', 'status', 'cmdline'].map((file) => readFile(`/proc/${pid}/${file}`, 'utf8')));
		// VmRSS rather than VmHWM, which covers the whole life of the process.
		const rssKb = Number(status.match(/^VmRSS:\s+(\d+)/m)?.[1] ?? 0);
		return { ...parseProcStat(stat), rssKb, command: cmdline.replaceAll('\0', ' ').trim() };
	} catch {
		return null; // exited while being read
	}
}

async function listProcs() {
	if (process.platform === 'linux') {
		const pids = (await readdir('/proc')).filter((name) => /^\d+$/.test(name));
		return (await Promise.all(pids.map(linuxProc))).filter((p) => p !== null);
	}
	// -ww: never truncate the command line.
	const { stdout } = await promisify(execFile)('ps', ['-axww', '-o', 'pid=,ppid=,rss=,time=,command='], { maxBuffer: 2 ** 24 });
	return parsePs(stdout);
}

// Whatever `ollama serve` spawned does the inference; the server, app and CLI clients do not.
function inferenceProcs(procs: Proc[]) {
	const tree = procs.filter((p) => /^(\S*\/)?ollama serve(\s|$)/.test(p.command));
	const servers = tree.length;
	for (const parent of tree) tree.push(...procs.filter((p) => p.ppid === parent.pid && !tree.includes(p)));
	return tree.slice(servers);
}

export function startProbe({ intervalMs = 200 } = {}) {
	const cpu = new Map<number, { from: number; to: number }>();
	let peakKb = 0;
	let firstAt: number | undefined;
	let lastAt = 0;
	const sample = async () => {
		const at = performance.now();
		const procs = inferenceProcs(await listProcs());
		// A process that shows up after the first sample (cold load) counts from 0.
		for (const { pid, cpuSeconds } of procs) cpu.set(pid, { from: cpu.get(pid)?.from ?? (firstAt === undefined ? cpuSeconds : 0), to: cpuSeconds });
		peakKb = Math.max(peakKb, procs.reduce((sum, p) => sum + p.rssKb, 0));
		firstAt ??= at;
		lastAt = at;
	};

	const stopper = new AbortController();
	// A single loop, so two samples never overlap.
	const loop = (async () => {
		while (!stopper.signal.aborted) {
			await sample();
			await sleep(intervalMs, undefined, { signal: stopper.signal }).catch(() => {});
		}
		await sample();
	})();
	loop.catch(() => {}); // reported by stop()

	return {
		async stop() {
			stopper.abort();
			await loop;
			if (peakKb === 0) return null; // nothing visible, e.g. remote Ollama
			const used = [...cpu.values()].reduce((sum, { from, to }) => sum + to - from, 0);
			return { peakRamMb: peakKb / 1024, busyCores: used / ((lastAt - firstAt!) / 1000), pids: [...cpu.keys()] };
		}
	};
}

// Nearest-rank percentile of sorted values.
const percentile = (sorted: number[], p: number) => sorted[Math.ceil(p * sorted.length) - 1] ?? null;

export function probeLatency(urls: string[], { intervalMs = 200 } = {}) {
	const stopper = new AbortController();
	const runs = urls.map(async (url) => {
		const times: number[] = []; // successful requests only
		let failures = 0;
		while (!stopper.signal.aborted) {
			const started = performance.now();
			try {
				const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
				await response.arrayBuffer();
				if (response.ok) times.push(performance.now() - started);
				else failures++;
			} catch {
				failures++;
			}
			await sleep(intervalMs, undefined, { signal: stopper.signal }).catch(() => {});
		}
		times.sort((a, b) => a - b);
		return { url, count: times.length, failures, p50Ms: percentile(times, 0.5), p95Ms: percentile(times, 0.95) };
	});
	return {
		stop() {
			stopper.abort();
			return Promise.all(runs);
		}
	};
}
