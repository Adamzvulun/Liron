import { describe, expect, it, vi } from 'vitest';
import { measure, PEAK_CEILING, TARGET_LUFS } from '../api/_loudness.ts';
import { innSheets } from '../api/partner.ts';
import type { Env } from '../api/voice.ts';
import {
  audioOf,
  FLASH_MODEL,
  handle,
  leveled,
  LITE_MODEL,
  MAX_AUDIO,
  STYLE,
  voiceOf,
} from '../api/voice.ts';

const ENV: Env = {
  GEMINI_API_KEY: 'gemini_test',
  VITE_SUPABASE_URL: 'https://project.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
};
const LINE = 'مرحبا، كيفك اليوم؟';
const sheets = [...innSheets()];
const isWoman = (n: number) =>
  sheets.find(([k]) => k === n)?.[1].persona.about.startsWith('You are a woman.');
const WOMAN = sheets.find(([n]) => isWoman(n))?.[0] ?? -1;
const MAN = sheets.find(([n]) => !isWoman(n))?.[0] ?? -1;

const WAV = Buffer.from('RIFF....WAVEfmt fake audio');
/** An interactions answer shaped like Google's: steps, a model_output one holding base64 audio. */
const audioAnswer = (b64 = WAV.toString('base64')) =>
  Response.json({
    steps: [
      { type: 'user_input', content: [{ type: 'text', text: 'x' }] },
      { type: 'model_output', content: [{ type: 'audio', mime_type: 'audio/wav', data: b64 }] },
    ],
  });

function request(
  body: unknown = { regular: WOMAN, text: LINE },
  token: string | null = 't',
  method = 'POST',
) {
  return new Request('https://waymark.example/api/voice', {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });
}

function fakes({
  claim = () => Response.json(19),
  gemini = () => audioAnswer() as Response | Promise<Response>,
}: { claim?: () => Response; gemini?: (model: string) => Response | Promise<Response> } = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    if (String(url).includes('supabase.co')) return claim();
    return gemini(JSON.parse(String(init?.body)).model);
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}
const gemini = (calls: { url: string; init: RequestInit }[]) =>
  calls.filter((c) => c.url.includes('googleapis'));

describe('POST /api/voice (ADR 0064)', () => {
  it('claims a line, asks Flash, and answers the WAV bytes', async () => {
    const { calls, fetchFn } = fakes();
    const res = await handle(request(), ENV, fetchFn);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('audio/wav');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(Buffer.from(await res.arrayBuffer())).toEqual(WAV);
    expect(calls[0]?.url).toBe('https://project.supabase.co/rest/v1/rpc/claim_voice_line');
    const [g] = gemini(calls);
    expect(g?.url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
    expect(g?.init.headers).toMatchObject({ 'x-goog-api-key': 'gemini_test' });
    const sent = JSON.parse(String(g?.init.body));
    expect(sent.model).toBe(FLASH_MODEL);
    // The steps-based API refuses `role: 'user'` with a 400 (seen live, 2026-12-10).
    expect(sent.input[0].type).toBe('user_input');
    expect(sent.response_format).toEqual({ type: 'audio' });
    expect(sent.input[0].content[0]).toMatchObject({
      text: LINE,
      annotations: [{ type: 'speech_metadata', style: STYLE }],
    });
    expect(sent.generation_config.speech_config[0].voice).toBe(voiceOf(WOMAN));
  });

  it('picks a voice by gender, and the lists are used round the circle', () => {
    expect(['Kore', 'Aoede']).toContain(voiceOf(WOMAN));
    expect(['Charon', 'Puck']).toContain(voiceOf(MAN));
    expect(voiceOf(-5)).toBeNull();
    const women = sheets.filter(([n]) => isWoman(n)).map(([n]) => voiceOf(n));
    expect(women.slice(0, 3)).toEqual(['Kore', 'Aoede', 'Kore']);
  });

  it('turns away the wrong method, a signed-out caller, and a missing key without a claim', async () => {
    const { fetchFn } = fakes();
    expect((await handle(request(undefined, 't', 'GET'), ENV, fetchFn)).status).toBe(405);
    expect((await handle(request(undefined, null), ENV, fetchFn)).status).toBe(401);
    for (const env of [
      { ...ENV, GEMINI_API_KEY: undefined },
      { ...ENV, VITE_SUPABASE_URL: undefined },
    ]) {
      const res = await handle(request(), env, fetchFn);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: 'not-set-up' });
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('refuses an unknown regular, a bad or long text, with no claim', async () => {
    const { fetchFn } = fakes();
    for (const body of [
      { regular: 99999, text: LINE },
      { regular: '1', text: LINE },
      { regular: WOMAN, text: 'hello' },
      { regular: WOMAN, text: 5 },
      { regular: WOMAN, text: 'ا'.repeat(161) },
    ]) {
      const res = await handle(request(body), ENV, fetchFn);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'bad-request' });
    }
    expect(
      (
        await handle(
          new Request('https://x/api/voice', {
            method: 'POST',
            headers: { Authorization: 'Bearer t' },
            body: 'nope',
          }),
          ENV,
          fetchFn,
        )
      ).status,
    ).toBe(400);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('answers 429 for the daily limit and for the site’s day, and never calls Gemini', async () => {
    for (const [n, error] of [
      [-1, 'daily-limit'],
      [-2, 'site-limit'],
    ] as const) {
      const { calls, fetchFn } = fakes({ claim: () => Response.json(n) });
      const res = await handle(request(), ENV, fetchFn);
      expect(res.status).toBe(429);
      expect(await res.json()).toEqual({ error });
      expect(gemini(calls)).toHaveLength(0);
    }
  });

  it('uses Lite when Flash is out of quota or busy', async () => {
    for (const status of [429, 503]) {
      const { calls, fetchFn } = fakes({
        gemini: (m) => (m === FLASH_MODEL ? new Response('quota', { status }) : audioAnswer()),
      });
      expect((await handle(request(), ENV, fetchFn)).status).toBe(200);
      expect(JSON.parse(String(gemini(calls)[1]?.init.body)).model).toBe(LITE_MODEL);
    }
  });

  it('keeps the claim and answers 502, without Lite, when Flash fails otherwise', async () => {
    const { calls, fetchFn } = fakes({
      gemini: () => new Response('secret upstream body', { status: 500 }),
    });
    const res = await handle(request(), ENV, fetchFn);
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('secret');
    expect(gemini(calls)).toHaveLength(1);
    expect(calls[0]?.url).toContain('claim_voice_line');
  });

  it('answers 502 when both models are out of quota, on a timeout, and on audio too big or missing', async () => {
    const timeout = () => Promise.reject(new DOMException('slow', 'TimeoutError'));
    const big = audioAnswer(Buffer.alloc(MAX_AUDIO + 1).toString('base64'));
    for (const g of [
      () => new Response('', { status: 429 }),
      timeout,
      () => big.clone(),
      () => Response.json({ steps: [] }),
    ]) {
      const res = await handle(request(), ENV, fakes({ gemini: g }).fetchFn);
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: 'failed' });
    }
  });

  it('finds the audio in the model_output step, and nowhere else', () => {
    expect(
      audioOf({ steps: [{ type: 'model_output', content: [{ type: 'audio', data: 'QUJD' }] }] }),
    ).toBe('QUJD');
    expect(audioOf({ steps: [{ type: 'user_input', content: [{ data: 'QUJD' }] }] })).toBeNull();
    expect(
      audioOf({ steps: [{ type: 'model_output', content: [{ type: 'text', data: 'QUJD' }] }] }),
    ).toBeNull();
    for (const odd of [null, {}, { steps: 'x' }, { steps: [null, { type: 'model_output' }] }]) {
      expect(audioOf(odd)).toBeNull();
    }
  });
});

/** A 16-bit mono WAV of a 997 Hz tone. */
function toneWav(amplitude: number, spike = 0) {
  const rate = 24000;
  const wav = Buffer.alloc(44 + rate * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(rate * 2, 40);
  for (let i = 0; i < rate; i++) {
    const v = amplitude * Math.sin((2 * Math.PI * 997 * i) / rate);
    wav.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  if (spike) wav.writeInt16LE(Math.round(spike * 32767), 44 + 100 * 2);
  return wav;
}
const read = (wav: Uint8Array) => {
  const samples = Float32Array.from(
    { length: (wav.length - 44) / 2 },
    (_, i) => Buffer.from(wav).readInt16LE(44 + i * 2) / 32768,
  );
  return measure([samples], 24000);
};

describe('a regular’s line is as loud as the app’s recordings (#1661)', () => {
  const answered = async (sent: Buffer) => {
    const { fetchFn } = fakes({ gemini: () => audioAnswer(sent.toString('base64')) });
    const res = await handle(request(), ENV, fetchFn);
    return Buffer.from(await res.arrayBuffer());
  };

  for (const [name, amplitude] of [
    ['a quiet', 0.01],
    ['a loud', 0.9],
  ] as const) {
    it(`${name} line comes out at the target`, async () => {
      const sent = toneWav(amplitude);
      const got = await answered(sent);
      expect(got.length).toBe(sent.length);
      expect(got.subarray(0, 44)).toEqual(sent.subarray(0, 44));
      expect(read(got).lufs).toBeCloseTo(TARGET_LUFS, 1);
    });
  }

  it('a quiet line with one sharp peak is raised only to the ceiling', async () => {
    const got = await answered(toneWav(0.01, 0.5));
    expect(read(got).peak).toBeCloseTo(PEAK_CEILING, 1);
    expect(read(got).lufs).toBeLessThan(TARGET_LUFS - 1);
  });

  it('silence, another format and a cut-off file come back as they were', async () => {
    const quiet = toneWav(0);
    const float = toneWav(0.5);
    float.writeUInt16LE(3, 20);
    const cut = toneWav(0.5).subarray(0, 30);
    for (const sent of [quiet, float, cut, WAV]) {
      expect(leveled(sent)).toBe(sent);
      expect(await answered(sent)).toEqual(sent);
    }
  });

  const chunk = (id: string, body: Buffer, size = body.length) => {
    const head = Buffer.alloc(8);
    head.write(id);
    head.writeUInt32LE(size, 4);
    return Buffer.concat([head, body, Buffer.alloc(body.length % 2)]);
  };
  const riff = (...chunks: Buffer[]) =>
    chunk('RIFF', Buffer.concat([Buffer.from('WAVE'), ...chunks]));
  const plain = toneWav(0.01);
  const fmt = plain.subarray(20, 36);
  const samples = plain.subarray(44);

  /** Both come out at the target, with nothing before the samples changed. */
  const levels = async (sent: Buffer, channels: number) => {
    const got = await answered(sent);
    const start = sent.indexOf('data') + 8;
    expect(got.length).toBe(sent.length);
    expect(got.subarray(0, start)).toEqual(sent.subarray(0, start));
    const out = Array.from({ length: channels }, (_, c) =>
      Float32Array.from(
        { length: (got.length - start) / (2 * channels) },
        (_, i) => got.readInt16LE(start + 2 * (i * channels + c)) / 32768,
      ),
    );
    expect(measure(out, 24000).lufs).toBeCloseTo(TARGET_LUFS, 1);
  };

  it('reads past an odd-sized chunk, and a data size that was never filled in', async () => {
    const list = chunk('LIST', Buffer.from('INFOx'));
    await levels(riff(chunk('fmt ', fmt), list, chunk('data', samples, 0xffffffff)), 1);
  });

  it('reads stereo behind the long header', async () => {
    const long = Buffer.alloc(40);
    fmt.copy(long);
    long.writeUInt16LE(0xfffe, 0);
    long.writeUInt16LE(2, 2);
    long.writeUInt32LE(24000 * 4, 8);
    long.writeUInt16LE(4, 12);
    long.writeUInt16LE(22, 16); // the extension's size, then valid bits, speakers and the format
    long.writeUInt16LE(16, 18);
    long.writeUInt32LE(3, 20);
    long.writeUInt16LE(1, 24);
    const both = Buffer.alloc(samples.length * 2);
    for (let i = 0; i < samples.length; i += 2) {
      both.writeInt16LE(samples.readInt16LE(i), i * 2);
      both.writeInt16LE(Math.round(samples.readInt16LE(i) / 2), i * 2 + 2);
    }
    await levels(riff(chunk('fmt ', long), chunk('data', both)), 2);
  });

  it('a nearly silent line comes back as it was, not raised into hiss', async () => {
    const sent = toneWav(1 / 32767);
    expect(await answered(sent)).toEqual(sent);
  });
});
