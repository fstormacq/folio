// Used by update-truenas.sh, inside the app image. The snapshot goes through stdin/stdout, so that
// the script never needs to know where the volume is or to change the owner of its files.
//   save     writes a verified snapshot of the database to stdout
//   check    fails unless stdin is a valid snapshot
//   restore  replaces the database with the snapshot on stdin (the app must be stopped)
import Database from 'better-sqlite3';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';

const databasePath = resolve(process.env.DATABASE_PATH ?? './data/app.sqlite');
process.umask(0o077);

function verify(path) {
	const database = new Database(path, { fileMustExist: true });
	try {
		const result = database.pragma('integrity_check', { simple: true });
		if (result !== 'ok') throw new Error(`Base endommagée : ${result}`);
		// An empty file is a valid SQLite database: make sure this is ours.
		database.prepare('SELECT count(*) FROM schema_migrations').get();
	} finally {
		database.close();
	}
}

async function save(folder) {
	const copy = join(folder, 'copy.sqlite');
	const database = new Database(databasePath, { fileMustExist: true });
	try {
		await database.backup(copy);
	} finally {
		database.close();
	}
	verify(copy);
	await pipeline(createReadStream(copy), process.stdout);
}

async function check(folder) {
	const copy = join(folder, 'copy.sqlite');
	await pipeline(process.stdin, createWriteStream(copy));
	verify(copy);
}

async function restore() {
	// Same folder as the database: the final rename is atomic.
	const incoming = `${databasePath}.restoring`;
	try {
		await pipeline(process.stdin, createWriteStream(incoming));
		verify(incoming);
		// A leftover journal would be replayed over the restored file.
		for (const suffix of ['-wal', '-shm']) await rm(databasePath + suffix, { force: true });
		await rename(incoming, databasePath);
	} finally {
		for (const suffix of ['', '-wal', '-shm', '-journal']) await rm(incoming + suffix, { force: true });
	}
}

const modes = { save, check, restore };
const mode = modes[process.argv[2]];
if (!mode) {
	console.error('Usage : db-snapshot.mjs save|check|restore');
	process.exit(2);
}
const folder = await mkdtemp(join(tmpdir(), 'folio-snapshot-'));
try {
	await mode(folder);
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
} finally {
	await rm(folder, { recursive: true, force: true });
}
