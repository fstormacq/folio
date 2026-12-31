/**
 * `npm run dev`: development server on a separate database, filled with fictional data and
 * signed in automatically. `--reset` rebuilds it. `npm run dev:data` uses the regular database.
 */
import Database from 'better-sqlite3';
import { execFileSync, spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { civilToday, seedSandbox } from './sandbox-seed.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const databasePath = resolve(root, 'data/sandbox.sqlite');
const args = process.argv.slice(2);
const viteArgs = args.filter((arg) => arg !== '--reset' && arg !== '--no-server');

const env = {
	...process.env,
	DATABASE_PATH: databasePath,
	FOLIO_SANDBOX: '1',
	OLLAMA_URL: process.env.OLLAMA_URL || 'http://localhost:11434',
	AI_MODEL: process.env.AI_MODEL || 'granite4.2:3b-q4_K_M'
};

if (args.includes('--reset')) for (const suffix of ['', '-wal', '-shm']) rmSync(databasePath + suffix, { force: true });
execFileSync(process.execPath, [resolve(root, 'scripts/migrate.mjs')], { env, stdio: 'inherit' });

const database = new Database(databasePath);
database.pragma('foreign_keys = ON');
const account = database.prepare('SELECT created_at FROM users ORDER BY created_at LIMIT 1').get();
if (!account) {
	seedSandbox(database, civilToday());
	console.info('Bac à sable créé.');
} else {
	const days = Math.floor((Date.now() - Date.parse(account.created_at)) / 86_400_000);
	if (days > 0) console.info(`Bac à sable créé il y a ${days} jour${days > 1 ? 's' : ''} : « npm run dev:reset » remet ses dates à aujourd’hui.`);
}
database.close();

if (!args.includes('--no-server')) {
	const vite = spawn(process.execPath, [resolve(root, 'node_modules/vite/bin/vite.js'), 'dev', ...viteArgs], { cwd: root, env, stdio: 'inherit' });
	for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => vite.kill(signal));
	vite.on('exit', (code) => process.exit(code ?? 0));
}
