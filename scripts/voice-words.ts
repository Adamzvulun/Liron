// Voices the Maknuune words (#778, ADR 0065): public/audio/words/<id>.mp3, made once and committed.
// 20 words per Gemini call, split on silences, each clip Whisper-checked against its spelling.
// Re-runnable: ids already on disk are skipped. A daily quota stops the run cleanly.
//
//   GEMINI_API_KEY=… GROQ_KEY=… node scripts/voice-words.ts
//
// Needs ffmpeg on the path. The voice and style are the regulars' (api/voice.ts).
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STYLE } from '../api/voice.ts';
import { heardMatches } from './voice-words-match.ts';

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const GROQ = 'https://api.groq.com/openai/v1/audio/transcriptions';
const OUT = new URL('../public/audio/words/', import.meta.url).pathname;
const WORDS = (
  JSON.parse(
    readFileSync(new URL('../content/arabic/maknuune-words.json', import.meta.url), 'utf8'),
  ) as { words: { id: number; lemma: string }[] }
).words;
const BATCH = 20;
const GAP_MS = 6000;
const SEP = process.env['VOICE_SEP'] ?? '،\n\n';

const gemKey = process.env['GEMINI_API_KEY'] ?? '';
const groqKey = process.env['GROQ_KEY'] ?? '';
if (!gemKey || !groqKey) throw new Error('Set GEMINI_API_KEY and GROQ_KEY.');
mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'voice-words-'));

class Quota extends Error {}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let calls = 0;
let last = 0;

async function tts(text: string): Promise<Buffer> {
  for (let attempt = 0; ; attempt++) {
    await sleep(Math.max(0, last + GAP_MS - Date.now()));
    last = Date.now();
    calls++;
    const res = await fetch(GEMINI, {
      method: 'POST',
      headers: { 'x-goog-api-key': gemKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'gemini-3.8-flash-tts',
        input: [
          {
            type: 'user_input',
            content: [
              { type: 'text', text, annotations: [{ type: 'speech_metadata', style: STYLE }] },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice: 'Kore' }] },
      }),
    });
    if (res.status === 429) {
      const body = await res.text();
      if (/per ?day|daily/i.test(body) || attempt >= 3) throw new Quota(body.slice(0, 300));
      const wait = Number(res.headers.get('retry-after')) || 30;
      console.log(`429, waiting ${wait}s`);
      await sleep(wait * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status} ${await res.text()}`);
    const body = (await res.json()) as {
      steps?: { type: string; content?: { type: string; data?: string }[] }[];
    };
    const data = body.steps
      ?.find((s) => s.type === 'model_output')
      ?.content?.find((c) => c.type === 'audio')?.data;
    if (!data) throw new Error('Gemini: no audio in the answer');
    return Buffer.from(data, 'base64');
  }
}

/** The speech stretches of a wav, found by its silences: [start, end] seconds. */
function segments(wav: string): [number, number][] {
  const r = spawnSync(
    'ffmpeg',
    ['-i', wav, '-af', 'silencedetect=noise=-35dB:d=0.3', '-f', 'null', '-'],
    {
      encoding: 'utf8',
    },
  );
  const log = r.stderr;
  const total = /Duration: (\d+):(\d+):([\d.]+)/.exec(log);
  if (!total) throw new Error('ffmpeg: no duration');
  const end = Number(total[1]) * 3600 + Number(total[2]) * 60 + Number(total[3]);
  const starts = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const out: [number, number][] = [];
  let from = 0;
  for (let i = 0; i <= starts.length; i++) {
    const to = starts[i] ?? end;
    if (to - from > 0.1) out.push([from, to]);
    from = ends[i] ?? end;
  }
  return out;
}

function clip(wav: string, [a, b]: [number, number], mp3: string): void {
  execFileSync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-ss',
    String(Math.max(0, a - 0.05)),
    '-to',
    String(b + 0.05),
    '-i',
    wav,
    '-ac',
    '1',
    '-ar',
    '22050',
    '-b:a',
    '32k',
    mp3,
  ]);
}

async function whisper(mp3: string): Promise<string> {
  const form = new FormData();
  form.set('model', 'whisper-large-v3');
  form.set('language', 'ar');
  form.set('file', new Blob([readFileSync(mp3)], { type: 'audio/mpeg' }), 'w.mp3');
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(GROQ, {
      method: 'POST',
      headers: { authorization: `Bearer ${groqKey}` },
      body: form,
    });
    if (res.status === 429 && attempt < 3) {
      await sleep((Number(res.headers.get('retry-after')) || 10) * 1000);
      continue;
    }
    if (res.status === 429) throw new Quota(`Groq kept answering 429`);
    if (!res.ok) throw new Error(`Groq HTTP ${res.status} ${await res.text()}`);
    return ((await res.json()) as { text: string }).text;
  }
}

/** One batch's clips, one per word, or null when the audio doesn't split into that many. */
async function batchClips(words: typeof WORDS): Promise<string[] | null> {
  const wav = join(tmp, 'b.wav');
  writeFileSync(wav, await tts(words.map((w) => w.lemma).join(SEP)));
  const segs = segments(wav);
  if (segs.length !== words.length) {
    console.log(`  got ${segs.length} segments for ${words.length} words`);
    return null;
  }
  return segs.map((s, i) => {
    const mp3 = join(tmp, `c${i}.mp3`);
    clip(wav, s, mp3);
    return mp3;
  });
}

const kept: number[] = [];
const dropped: { lemma: string; heard: string }[] = [];
let stopped = '';

async function check(w: (typeof WORDS)[number], mp3: string): Promise<void> {
  const heard = await whisper(mp3);
  if (heardMatches(w.lemma, heard)) {
    // copy then rename, so a killed run never leaves a cut clip that a rerun would keep
    writeFileSync(`${OUT}${w.id}.mp3.part`, readFileSync(mp3));
    renameSync(`${OUT}${w.id}.mp3.part`, `${OUT}${w.id}.mp3`);
    kept.push(w.id);
  } else dropped.push({ lemma: w.lemma, heard });
}

try {
  const todo = WORDS.filter((w) => !existsSync(`${OUT}${w.id}.mp3`));
  const limit = Number(process.env['VOICE_LIMIT']) || todo.length;
  for (let i = 0; i < Math.min(todo.length, limit); i += BATCH) {
    const words = todo.slice(i, i + BATCH);
    console.log(`batch ${i / BATCH + 1}: ${words.length} words`);
    let clips = await batchClips(words);
    clips ??= await batchClips(words); // one retry
    if (clips) for (const [j, w] of words.entries()) await check(w, clips[j] ?? '');
    else
      for (const w of words) {
        const wav = join(tmp, 'one.wav');
        writeFileSync(wav, await tts(w.lemma));
        const mp3 = join(tmp, 'one.mp3');
        clip(wav, [0, segments(wav).at(-1)?.[1] ?? 99], mp3);
        await check(w, mp3);
      }
  }
} catch (e) {
  if (!(e instanceof Quota)) throw e;
  stopped = `quota hit: ${e.message}`;
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

// The new clips to the app's loudness (#1661).
execFileSync(process.execPath, [new URL('./level-audio.ts', import.meta.url).pathname], {
  stdio: 'inherit',
});

const size = readdirSync(OUT).reduce((n, f) => n + statSync(join(OUT, f)).size, 0);
console.log(
  `kept ${kept.length}, dropped ${dropped.length}, ${calls} Gemini calls, ${size} bytes in total`,
);
for (const d of dropped) console.log(`dropped ${d.lemma}: heard "${d.heard}"`);
if (stopped) {
  console.log(stopped);
  process.exitCode = 2;
}

// The browser can't list public/, so the voiced ids go to a file the word chapters read (#779).
const voiced = readdirSync(OUT)
  .filter((f) => f.endsWith('.mp3'))
  .map((f) => Number(f.slice(0, -4)))
  .sort((a, b) => a - b);
writeFileSync(
  new URL('../content/arabic/maknuune-voiced.json', import.meta.url),
  JSON.stringify({ ids: voiced }) + '\n',
);
