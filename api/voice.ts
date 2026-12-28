/**
 * The regulars speak aloud (ADR 0064): a Vercel function that reads one regular's Arabic line with
 * Gemini's free TTS.
 *
 * POST /api/voice, `Authorization: Bearer <the learner's Supabase access token>`, JSON
 * `{ regular, text }`: the regular's number (as api/partner.ts numbers them) and the line, Arabic
 * only and at most 160 characters. Answers a WAV, or `{ error }` with a code of `PartnerFailure`.
 * Only the line goes to Google, never the player's words. The WAV is brought to the loudness of the
 * app's recordings before it goes out. Nothing is stored. The claim
 * (claim_voice_line: 10 a day each, 11 a day for the site) comes before the call, and a call that
 * fails keeps it. Self-contained like partner.ts, whose helpers it imports.
 */

import { measure, PEAK_CEILING, TARGET_LUFS } from './_loudness.ts';
import {
  claim,
  cleanArabic,
  innSheets,
  type Env as PartnerEnv,
  type PartnerFailure,
} from './partner.ts';

export interface Env extends PartnerEnv {
  GEMINI_API_KEY?: string;
}

export const FLASH_MODEL = 'gemini-3.8-flash-tts';
export const LITE_MODEL = 'gemini-3.8-flash-lite-tts';
export const STYLE =
  'spoken in a natural Palestinian Arabic (Levantine) accent, relaxed and clear, for a learner';
const URL_ = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const VOICES = { women: ['Kore', 'Aoede'], men: ['Charon', 'Puck'] };
// Claim (8 s) + Flash + Lite stays under vercel.json's 30 s.
const TIMEOUT_MS = 10_000;
/** A short line is about 115 kB; far more than this is not a line. */
export const MAX_AUDIO = 2 * 1024 * 1024;

const STATUS: Partial<Record<PartnerFailure, number>> = {
  method: 405,
  'signed-out': 401,
  'not-set-up': 503,
  'bad-request': 400,
  'daily-limit': 429,
  'site-limit': 429,
  failed: 502,
};

const fail = (error: PartnerFailure) =>
  new Response(JSON.stringify({ error }), {
    status: STATUS[error] ?? 502,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** The prebuilt voice for a regular: by gender, by place among regulars of that gender. */
export function voiceOf(regular: number): string | null {
  const sheets = [...innSheets()];
  const woman = (about: string) => about.startsWith('You are a woman.');
  const me = sheets.find(([n]) => n === regular)?.[1];
  if (!me) return null;
  const she = woman(me.persona.about);
  const list = she ? VOICES.women : VOICES.men;
  const index = sheets
    .filter(([, s]) => woman(s.persona.about) === she)
    .findIndex(([n]) => n === regular);
  return list[index % list.length] ?? null;
}

/** The audio's base64 from an interactions answer: the last `audio` item of a model_output step, as Google's docs read it. */
export function audioOf(json: unknown): string | null {
  const steps = (json as { steps?: unknown })?.steps;
  if (!Array.isArray(steps)) return null;
  let found: string | null = null;
  for (const step of steps) {
    if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue;
    for (const item of step.content) {
      if (item?.type === 'audio' && typeof item.data === 'string' && item.data) found = item.data;
    }
  }
  return found;
}

const ascii = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at, at + 4));

/** Where a 16-bit PCM WAV's samples are, or null when this isn't one. */
function pcm16(wav: Uint8Array) {
  if (ascii(wav, 0) !== 'RIFF' || ascii(wav, 8) !== 'WAVE') return null;
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  let channels = 0;
  let rate = 0;
  for (let at = 12; at + 8 <= wav.length;) {
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (ascii(wav, at) === 'fmt ' && size >= 16 && body + 16 <= wav.length) {
      // 1 is PCM; 0xfffe is the long header, whose own code says PCM again.
      let format = view.getUint16(body, true);
      if (format === 0xfffe && size >= 40 && body + 26 <= wav.length) {
        format = view.getUint16(body + 24, true);
      }
      if (format !== 1 || view.getUint16(body + 14, true) !== 16) return null;
      channels = view.getUint16(body + 2, true);
      rate = view.getUint32(body + 4, true);
    } else if (ascii(wav, at) === 'data') {
      if (channels < 1 || channels > 2 || rate < 8000 || rate > 96000) return null;
      const count = Math.floor(Math.min(size, wav.length - body) / (2 * channels));
      return count ? { view, start: body, count, channels, rate } : null;
    }
    at = body + size + (size % 2);
  }
  return null;
}

/**
 * The line at the loudness of every recording (#1661), its peak kept under the ceiling. What can't
 * be read as 16-bit WAV, and what is silent or nearly so, comes back as it was.
 */
export function leveled(wav: Uint8Array): Uint8Array {
  const pcm = pcm16(wav);
  if (!pcm) {
    console.error('voice: not a WAV to level');
    return wav;
  }
  const { view, start, count, channels, rate } = pcm;
  const samples = Array.from({ length: channels }, (_, c) =>
    Float32Array.from(
      { length: count },
      (_, i) => view.getInt16(start + 2 * (i * channels + c), true) / 32768,
    ),
  );
  const { lufs, peak } = measure(samples, rate);
  // Silence, or nearly: raising it would only make a loud hiss.
  if (lufs < -60) return wav;
  const gain = 10 ** (Math.min(TARGET_LUFS - lufs, PEAK_CEILING - peak) / 20);
  const out = Uint8Array.from(wav);
  const write = new DataView(out.buffer);
  for (let i = 0; i < count * channels; i++) {
    const v = Math.round(view.getInt16(start + 2 * i, true) * gain);
    write.setInt16(start + 2 * i, Math.max(-32768, Math.min(32767, v)), true);
  }
  return out;
}

/** One model's WAV bytes, 'retry' when it is busy or out of quota (429, 503), null on any other failure. */
async function speak(
  model: string,
  key: string,
  text: string,
  voice: string,
  fetchFn: typeof fetch,
): Promise<Uint8Array | 'retry' | null> {
  let res: Response;
  try {
    res = await fetchFn(URL_, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        model,
        input: [
          {
            type: 'user_input',
            content: [
              { type: 'text', text, annotations: [{ type: 'speech_metadata', style: STYLE }] },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice }] },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    console.error('voice: call failed', model, e instanceof Error ? e.name : e);
    return null;
  }
  if (res.status === 429 || res.status === 503) return 'retry';
  if (!res.ok) {
    console.error('voice: refused', model, res.status);
    return null;
  }
  const b64 = audioOf(await res.json().catch(() => null));
  // The decoded size is 3/4 of the base64's length.
  if (!b64 || (b64.length * 3) / 4 > MAX_AUDIO) {
    console.error('voice: no usable audio', model);
    return null;
  }
  return Buffer.from(b64, 'base64');
}

/** The handler, with its environment and `fetch` passed in so tests can fake both. */
export async function handle(
  request: Request,
  env: Env,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  if (request.method !== 'POST') return fail('method');
  const token = /^Bearer (\S+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token) return fail('signed-out');
  const { GEMINI_API_KEY, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } = env;
  if (!GEMINI_API_KEY || !VITE_SUPABASE_URL || !VITE_SUPABASE_PUBLISHABLE_KEY) {
    return fail('not-set-up');
  }
  const raw = await request.text().catch(() => '');
  let body: { regular?: unknown; text?: unknown } | null = null;
  try {
    body = JSON.parse(raw);
  } catch {
    // Turned away below.
  }
  let voice: string | null;
  try {
    voice = typeof body?.regular === 'number' ? voiceOf(body.regular) : null;
  } catch (e) {
    // The characters' content didn't reach the function (vercel.json's includeFiles).
    console.error('voice: content not found', e);
    return fail('failed');
  }
  const text = typeof body?.text === 'string' ? cleanArabic(body.text) : null;
  if (!voice || !text) return fail('bad-request');

  const left = await claim(
    VITE_SUPABASE_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY,
    token,
    fetchFn,
    'claim_voice_line',
  );
  if (typeof left !== 'number') return fail(left);

  for (const model of [FLASH_MODEL, LITE_MODEL]) {
    const wav = await speak(model, GEMINI_API_KEY, text, voice, fetchFn);
    if (wav === 'retry') continue;
    if (!wav) break;
    return new Response(leveled(wav) as BodyInit, {
      headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' },
    });
  }
  return fail('failed');
}

export default {
  fetch: (request: Request) => handle(request, process.env),
};
