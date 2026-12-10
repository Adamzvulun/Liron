// Remakes the coffee corner's own four recordings (#566, ADR 0064) in public/audio/phrases/.
// Made once and committed; never fetched live. Adam checks ح and ع by ear before new files are
// committed.
//
//   GEMINI_API_KEY=… node scripts/voice-phrases.ts
//
// Needs ffmpeg on the path. The voice and style are the regulars' (api/voice.ts).
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { STYLE } from '../api/voice.ts';

const URL_ = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const OUT = new URL('../public/audio/phrases/', import.meta.url).pathname;
const PHRASES = {
  salam: 'السلام عليكم',
  'salam-reply': 'وعليكم السلام',
  'sabah-nur': 'صباح النور',
  inshallah: 'إن شاء الله',
};

const key = process.env['GEMINI_API_KEY'];
if (!key) throw new Error('Set GEMINI_API_KEY.');
mkdirSync(OUT, { recursive: true });

for (const [name, text] of Object.entries(PHRASES)) {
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
  console.log(`${name}.mp3`);
}
