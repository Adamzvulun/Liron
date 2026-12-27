// Makes the coffee corner's own phrase recordings (#566, #783, ADR 0064) in public/audio/phrases/.
// Made once and committed; never fetched live. Adam checks ح and ع by ear before new files are
// committed.
//
//   GEMINI_API_KEY=… GROQ_KEY=… node scripts/voice-phrases.ts
//
// Files already on disk are kept. Each new clip is checked with Whisper (Groq) against its text;
// one retry, then the phrase is reported as failed and its file removed.
//
// Needs ffmpeg on the path. The voice and style are the regulars' (api/voice.ts).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { STYLE } from '../api/voice.ts';
import { heardMatches } from './voice-words-match.ts';

const URL_ = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const OUT = new URL('../public/audio/phrases/', import.meta.url).pathname;
const PHRASES = {
  salam: 'السلام عليكم',
  'salam-reply': 'وعليكم السلام',
  'sabah-nur': 'صباح النور',
  inshallah: 'إن شاء الله',
  'kif-halik': 'كيف حالِك',
  'shu-ismik': 'شو اسمِك',
  'min-wen-inti': 'من وين إنتي',
  'law-samahti': 'لو سمحتي',
  asfe: 'آسفة',
  bikhatrik: 'بخاطرِك',
  tfaddali: 'تفضّلي',
  'biddik-kis': 'بدِّك كيس',
};
const GROQ = 'https://api.groq.com/openai/v1/audio/transcriptions';

const key = process.env['GEMINI_API_KEY'] ?? '';
const groq = process.env['GROQ_KEY'] ?? '';
if (!key || !groq) throw new Error('Set GEMINI_API_KEY and GROQ_KEY.');
mkdirSync(OUT, { recursive: true });

async function voice(name: string, text: string): Promise<void> {
  const res = await fetch(URL_, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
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
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status} ${await res.text()}`);
  const body = (await res.json()) as {
    steps?: { type: string; content?: { type: string; data?: string }[] }[];
  };
  const data = body.steps
    ?.find((s) => s.type === 'model_output')
    ?.content?.find((c) => c.type === 'audio')?.data;
  if (!data) throw new Error(`${name}: no audio in the answer`);
  const wav = `${OUT}${name}.wav`;
  writeFileSync(wav, Buffer.from(data, 'base64'));
  try {
    execFileSync('ffmpeg', ['-y', '-i', wav, '-ac', '1', '-b:a', '48k', `${OUT}${name}.mp3`]);
  } finally {
    rmSync(wav, { force: true });
  }
}

async function heard(name: string): Promise<string> {
  const form = new FormData();
  form.set('model', 'whisper-large-v3');
  form.set('language', 'ar');
  form.set('file', new Blob([readFileSync(`${OUT}${name}.mp3`)], { type: 'audio/mpeg' }), 'p.mp3');
  const res = await fetch(GROQ, {
    method: 'POST',
    headers: { authorization: `Bearer ${groq}` },
    body: form,
  });
  if (!res.ok) throw new Error(`Groq HTTP ${res.status} ${await res.text()}`);
  return ((await res.json()) as { text: string }).text;
}

const failed: string[] = [];
for (const [name, text] of Object.entries(PHRASES)) {
  if (existsSync(`${OUT}${name}.mp3`)) continue;
  let ok = false;
  for (let attempt = 0; attempt < 2 && !ok; attempt++) {
    await voice(name, text);
    // an unchecked clip must not stay on disk: the next run would skip it as done
    const said = await heard(name).catch((e: unknown) => {
      rmSync(`${OUT}${name}.mp3`, { force: true });
      throw e;
    });
    ok = heardMatches(text, said);
    console.log(`${name}: Whisper heard "${said}" ${ok ? 'ok' : 'MISMATCH'}`);
  }
  if (!ok) {
    rmSync(`${OUT}${name}.mp3`, { force: true });
    failed.push(name);
  }
}
// The new clips to the app's loudness (#1661).
execFileSync(process.execPath, [new URL('./level-audio.ts', import.meta.url).pathname], {
  stdio: 'inherit',
});
if (failed.length) throw new Error(`Whisper never matched: ${failed.join(', ')}`);
