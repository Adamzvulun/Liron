// The songs' listening eval (Phase 15.3b, #525): a listen to each song you name, scored against
// LRCLIB's synced text, on the lyrics path (LRCLIB's words as the hint). Run by hand, never in CI: it calls Gemini (paid) and the explain chain.
//
//   echo '[{"video":"<11-char id>","lrclibId":123}]' > /path/outside/the/repo/songs.json
//   GEMINI_SONGS_API_KEY=… GROQ_API_KEY=… ANTHROPIC_API_KEY=… node scripts/song-eval.ts /path/outside/the/repo/songs.json
//
// GEMINI_SONGS_API_KEY is the paid songs key (its own Google Cloud project, billing on); the free
// tier's limits would starve a run. Keep the list file out of git: no lyrics and no ids are committed.
// SONGS_GEMINI_MODELS picks the models (default: the function's). Prints the issue's pass marks
// and exits 1 when one is missed.
// SONG_EVAL_BY_EAR=1 withholds the lyrics and scores the by-ear path instead (two listens, settled
// by Claude; ANTHROPIC_WORKSPACE_ID too for an organization-wide key).
import { readFileSync, writeFileSync } from 'node:fs';
import {
  askListen,
  explainBatch,
  modelFor,
  modelsOf,
  plainOf,
  settleHeard,
  type Ctx,
  type Env,
  type Line,
} from '../api/song.ts';
import { alignLines, edits, nearWord, normalize, parseSynced } from './song-score.ts';

const env: Env = process.env;
const key = env.GEMINI_SONGS_API_KEY;
const file = process.argv[2];
if (!key || !file) {
  console.error('Usage: GEMINI_SONGS_API_KEY=… node scripts/song-eval.ts <songs.json>');
  process.exit(2);
}
const byEar = process.env.SONG_EVAL_BY_EAR === '1';
const songs = JSON.parse(readFileSync(file, 'utf8')) as { video: string; lrclibId: number }[];

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? NaN;
const ctx: Ctx = { env, f: fetch, user: 'eval', rpc: async () => 0, rows: async () => [] };

const werAll: number[] = [];
const startErrors: number[] = [];
// SONG_EVAL_OUT=<file> keeps each listen (outside the repo), to replay the scoring without paying again.
const kept: unknown[] = [];
let latinOk = 0;
let latinAll = 0;
for (const [n, s] of songs.entries()) {
  const rec = (await (
    await fetch(`https://lrclib.net/api/get/${s.lrclibId}`, {
      headers: { 'User-Agent': 'Waymark song-eval (https://github.com/Adamzvulun/Liron)' },
    })
  ).json()) as { duration: number; syncedLyrics: string; plainLyrics: string | null };
  const ref = parseSynced(rec.syncedLyrics);
  // The lyrics path, as the app takes it for every song LRCLIB has: its words go in as the hint.
  // SONG_EVAL_BY_EAR=1 withholds them and takes the by-ear path instead: two listens, settled.
  const hint = byEar ? null : plainOf({ synced: rec.syncedLyrics, plain: rec.plainLyrics });
  const model = modelFor(modelsOf(env), 0);
  // SONG_EVAL_ANY_LENGTH=1: the upload's length may not be LRCLIB's (an intro, a live take), and the
  // app checks lines against the player's real length; allow the full 10-minute listen instead.
  const length = process.env.SONG_EVAL_ANY_LENGTH === '1' ? 600 : rec.duration;
  // SONG_EVAL_CONTEXT=1 (#662): the by-ear listen also gets the video's title and channel, from
  // YouTube's oEmbed as the app would see them.
  const meta =
    process.env.SONG_EVAL_CONTEXT === '1'
      ? ((await (
          await fetch(
            `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${s.video}&format=json`,
          )
        )
          .json()
          .catch(() => null)) as { title?: string; author_name?: string } | null)
      : null;
  const context = meta ? `${meta.title ?? ''}\n${meta.author_name ?? ''}`.trim() : undefined;
  // SONG_EVAL_AUDIO_ONLY=1 (#663): the audio track alone, about a quarter of the input tokens.
  // SONG_EVAL_MODEL overrides the first model (e.g. gemini-4-hydrogen).
  const got = await askListen(
    fetch,
    key,
    process.env.SONG_EVAL_MODEL ?? model,
    s.video,
    hint,
    length,
    {
      context,
      audioOnly: process.env.SONG_EVAL_AUDIO_ONLY === '1',
    },
  );
  let lines: Line[] = got.lines ?? [];
  const first = lines;
  // SONG_EVAL_NO_SETTLE=1 scores the first listen alone (half the cost; the settle barely helps).
  if (byEar && lines.length && process.env.SONG_EVAL_NO_SETTLE !== '1') {
    const settled = await settleHeard(ctx, key, s.video, lines, length, 0);
    if (!settled) console.error(`#${n + 1}: the settle failed; scoring the first listen`);
    else {
      // The first listen's score too, so a run shows what the settle changed.
      const refWords = parseSynced(rec.syncedLyrics).flatMap((r) => normalize(r.ar));
      const firstEdits = edits(
        refWords,
        lines.flatMap((l) => normalize(l.ar)),
        nearWord,
      );
      console.log(
        `#${n + 1}: first listen WER ${((100 * firstEdits) / Math.max(1, refWords.length)).toFixed(1)}%`,
      );
      // The doubts are kept, so a saved run can measure them against the lyrics (#660).
      lines = lines.map((l, i) => {
        const t = settled[i];
        return t ? { ...l, ar: t.ar, ...(t.doubt && { doubt: t.doubt }) } : l;
      });
    }
  }
  if (!lines.length) {
    console.log(
      `#${n + 1}: no usable listen (busy=${got.busy}, answered=${got.answered}, singing=${got.heard?.singing}, arabic=${got.heard?.arabic})`,
    );
    continue;
  }
  const refWords = ref.flatMap((r) => normalize(r.ar));
  const wer =
    edits(
      refWords,
      lines.flatMap((l) => normalize(l.ar)),
      nearWord,
    ) / Math.max(1, refWords.length);
  werAll.push(wer);
  // Each reference line is lined up, in order, with the heard line it was sung in.
  const path = alignLines(ref, lines);
  kept.push({ video: s.video, lrclibId: s.lrclibId, ref, lines, ...(byEar && { first }) });
  const errs = ref.map((r, i) => Math.abs((lines[path[i] ?? 0]?.start ?? 0) - r.start));
  startErrors.push(...errs);
  const timing = `median ${median(errs).toFixed(2)} s, ${Math.round((100 * errs.filter((e) => e <= 1).length) / errs.length)}% within 1 s`;
  // SONG_EVAL_NO_EXPLAIN=1 skips Claude's explaining (about $0.10 a song) when only the words count.
  for (let i = 0; i < lines.length && process.env.SONG_EVAL_NO_EXPLAIN !== '1'; i += 20) {
    const texts = [...new Set(lines.slice(i, i + 20).map((l) => l.ar))];
    const out = await explainBatch(ctx, texts, false);
    // Lines sung in English rightly have no Latin; only Arabic lines are scored.
    texts.forEach((ar, k) => {
      if (!/[\u0600-\u06FF]/u.test(ar)) return;
      latinAll++;
      if (out?.lines[k]?.latin) latinOk++;
      else console.error(`  no Latin: ${ar}`);
    });
  }
  console.log(
    `#${n + 1}: ${model}, ${lines.length} lines, WER ${(wer * 100).toFixed(1)}%, ${timing}`,
  );
}

if (process.env.SONG_EVAL_OUT) writeFileSync(process.env.SONG_EVAL_OUT, JSON.stringify(kept));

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
