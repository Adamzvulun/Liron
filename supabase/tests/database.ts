// The database tests' database: the real migrations on a stand-in for Supabase's auth. It is built
// once a run, dumped to the run's temp folder (globalSetup.ts) and loaded by every file that asks,
// which takes a fifth of the time. Each caller gets a database of its own.
import { PGlite } from '@electric-sql/pglite';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { inject } from 'vitest';

declare module 'vitest' {
  interface ProvidedContext {
    databaseFolder: string;
  }
}

/** A database built from nothing: the shim, then every migration in `migrations`. */
async function build(files: [name: string, sql: string][]) {
  const db = new PGlite();
  for (const [name, sql] of files)
    await db.exec(sql).catch((cause: Error) => {
      throw new Error(`${name} did not run: ${cause.message}`, { cause });
    });
  return db;
}

export async function preparedDatabase(
  migrations = join(import.meta.dirname, '..', 'migrations'),
  folder: string | undefined = inject('databaseFolder'),
) {
  const paths = readdirSync(migrations)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => join(migrations, f));
  const files = [join(import.meta.dirname, 'supabase-shim.sql'), ...paths].map(
    (path): [string, string] => [basename(path), readFileSync(path, 'utf8')],
  );
  // Without the run's folder (a config with no globalSetup) there is nothing to share.
  if (!folder) return build(files);
  // Named by everything that goes in, so a changed migration (watch mode) is never served the old one.
  const dump = join(folder, createHash('sha256').update(JSON.stringify(files)).digest('hex'));
  mkdirSync(folder, { recursive: true });
  // Below hookTimeout, so a lock left by a killed builder is named rather than timed out on.
  const until = performance.now() + 25_000;
  while (!existsSync(dump)) {
    try {
      // Test files run side by side: one builds, the others wait for it.
      writeFileSync(`${dump}.lock`, '', { flag: 'wx' });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      if (performance.now() > until)
        throw new Error(`Nothing was built in 25 s: ${dump}.lock is still held`, { cause: e });
      await setTimeout(50);
      continue;
    }
    try {
      if (existsSync(dump)) break;
      const db = await build(files);
      // Without it the copy recovers like after a crash, and every sequence skips 32 numbers.
      await db.exec('checkpoint');
      const tar = await db.dumpDataDir('none');
      writeFileSync(`${dump}.part`, Buffer.from(await tar.arrayBuffer()));
      renameSync(`${dump}.part`, dump);
      // The builder keeps what it built: a file run alone pays for no load.
      return db;
    } finally {
      rmSync(`${dump}.lock`);
    }
  }
  const db = new PGlite({ loadDataDir: new Blob([readFileSync(dump)]) });
  await db.waitReady;
  return db;
}
