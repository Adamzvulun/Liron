// The songs' listening eval (Phase 15.3b, #525): a listen to each song you name, scored against
// LRCLIB's synced text. Run by hand, never in CI: it calls Gemini (paid) and the explain chain.
//
//   echo '[{"video":"<11-char id>","lrclibId":123}]' > /path/outside/the/repo/songs.json
//   GEMINI_SONGS_API_KEY=… GROQ_API_KEY=… ANTHROPIC_API_KEY=… node scripts/song-eval.ts /path/outside/the/repo/songs.json
//
// GEMINI_SONGS_API_KEY is the paid songs key (its own Google Cloud project, billing on); the free
// tier's limits would starve a run. Keep the list file out of git: no lyrics and no ids are committed.
// SONGS_GEMINI_MODELS picks the models (default: the function's). Prints the issue's pass marks
// and exits 1 when one is missed.
import { readFileSync } from 'node:fs';
import {
  askListen,
  explainBatch,
  modelFor,
  modelsOf,
  type Ctx,
  type Env,
  type Line,
} from '../api/song.ts';

const env: Env = process.env;
const key = env.GEMINI_SONGS_API_KEY;
const file = process.argv[2];
if (!key || !file) {
  console.error('Usage: GEMINI_SONGS_API_KEY=… node scripts/song-eval.ts <songs.json>');
  process.exit(2);
}
const songs = JSON.parse(readFileSync(file, 'utf8')) as { video: string; lrclibId: number }[];

/** Alef/hamza forms, taa marbuta, ya/alef maqsura and marks folded, so spelling alone isn't an error. */
export const normalize = (s: string) =>
  s
    .replace(/[ً-ْٰـ]/gu, '')
    .replace(/[أإآٱ]/gu, 'ا')
    .replace(/[ؤئ]/gu, 'ء')
    .replace(/ة/gu, 'ه')
    .replace(/[ىي]/gu, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

/** Word edits (insert, delete, change) between two word lists. */
export function edits(a: string[], b: string[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row.push(
        Math.min(
          (prev[j] ?? 0) + 1,
          (row[j - 1] ?? 0) + 1,
          (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
        ),
      );
    prev = row;
  }
  return prev[b.length] ?? 0;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? NaN;
const ctx: Ctx = { env, f: fetch, user: 'eval', rpc: async () => 0, rows: async () => [] };

const werAll: number[] = [];
const startErrors: number[] = [];
let latinOk = 0;
let latinAll = 0;
for (const [n, s] of songs.entries()) {
  const rec = (await (
    await fetch(`https://lrclib.net/api/get/${s.lrclibId}`, {
      headers: { 'User-Agent': 'Waymark song-eval (https://github.com/Adamzvulun/Liron)' },
    })
  ).json()) as { duration: number; syncedLyrics: string };
  const ref = rec.syncedLyrics.split('\n').flatMap((r) => {
    const m = /^\[(\d+):([\d.]+)\]\s*(.+)$/.exec(r.trim());
    return m ? [{ start: Number(m[1]) * 60 + Number(m[2]), ar: m[3] ?? '' }] : [];
  });
  const model = modelFor(modelsOf(env), 0);
  const got = await askListen(fetch, key, model, s.video, null, rec.duration);
  const lines: Line[] = got.lines ?? [];
  if (!lines.length) {
    console.log(`#${n + 1}: no usable listen (busy=${got.busy})`);
    continue;
  }
  const refWords = ref.flatMap((r) => normalize(r.ar));
  const wer =
    edits(
      refWords,
      lines.flatMap((l) => normalize(l.ar)),
    ) / Math.max(1, refWords.length);
  werAll.push(wer);
  // Each reference line is matched to the heard line closest in words, then compared in time.
  for (const r of ref) {
    const rw = normalize(r.ar);
    const best = lines
      .map((l) => ({ l, d: edits(rw, normalize(l.ar)) }))
      .sort(
        (x, y) => x.d - y.d || Math.abs(x.l.start - r.start) - Math.abs(y.l.start - r.start),
      )[0];
    if (best) startErrors.push(Math.abs(best.l.start - r.start));
  }
  for (let i = 0; i < lines.length; i += 20) {
    const out = await explainBatch(
      ctx,
      [...new Set(lines.slice(i, i + 20).map((l) => l.ar))],
      false,
    );
    const asked = Math.min(20, lines.length - i);
    latinAll += out?.lines.length ?? asked;
    latinOk += out?.lines.filter((l) => l.latin).length ?? 0;
  }
  console.log(`#${n + 1}: ${model}, ${lines.length} lines, WER ${(wer * 100).toFixed(1)}%`);
}

const row = (name: string, value: number, pass: boolean) =>
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}: ${value}`) ?? pass;
const meanWer = werAll.reduce((a, b) => a + b, 0) / Math.max(1, werAll.length);
const within = startErrors.filter((e) => e <= 1).length / Math.max(1, startErrors.length);
const marks = [
  row(
    'median start error (s, want <= 0.5)',
    Number(median(startErrors).toFixed(2)),
    median(startErrors) <= 0.5,
  ),
  row('within 1 s (want >= 90%)', Math.round(within * 100), within >= 0.9),
  row('lenient WER (% , want <= 15)', Number((meanWer * 100).toFixed(1)), meanWer <= 0.15),
  row(
    'Latin pass rate (%, want >= 97)',
    Math.round((latinOk / Math.max(1, latinAll)) * 100),
    latinOk / Math.max(1, latinAll) >= 0.97,
  ),
];
process.exit(marks.every(Boolean) ? 0 : 1);
