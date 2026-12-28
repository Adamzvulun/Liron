// The first page's script limit (#137, #315, #1380; docs/process/SPEED.md): the entry script and every
// script index.html preloads with it, gzipped. ci.yml's `check` job builds and runs it, so the test
// of a merge (premerge.yml) has it too.
//   node scripts/first-load.ts [DIST]    after a build; DIST is `dist` when left out
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

// 1 kB = 1000 bytes. 175.6 kB on 2026-12-23 (the entry is 121.2 of it; #1055), plus 5%. The database
// library's live connection and file storage load when first needed (ADR 0072).
const LIMIT_KB = 184;

const dist = process.argv[2] ?? 'dist';
const html = readFileSync(`${dist}/index.html`, 'utf8');
const scripts = [
  ...html.matchAll(/<(script type="module"|link rel="modulepreload")[^>]* (?:src|href)="([^"]+)"/g),
];
const kb =
  scripts.reduce((sum, [, , file]) => sum + gzipSync(readFileSync(`${dist}${file}`)).length, 0) /
  1000;
const read = `first load ${kb.toFixed(1)} kB gzipped in ${scripts.length} scripts`;
// A file, so merge-when-green.sh names it after a red test of a merge; no title, so it prints this.
const fail = (why: string) => {
  console.error(`::error file=scripts/first-load.ts::${why}`);
  process.exitCode = 1;
};
// The entry alone would mean the preloads were not found, and a small sum would pass.
if (scripts.length < 2 || !scripts.some(([, tag]) => tag?.startsWith('script')))
  fail(`${dist}/index.html: the entry script and its preloads were not found (${read})`);
else if (kb > LIMIT_KB)
  fail(`${read}: ${(kb - LIMIT_KB).toFixed(2)} kB over the limit of ${LIMIT_KB} kB`);
else console.log(`${read} (limit ${LIMIT_KB} kB)`);
