import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { handle, type Env } from '../api/testing.ts';

// "Join the private testing" (ADR 0060): api/testing.ts against a fake Supabase.

const ENV: Env = {
  VITE_SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_SECRET_KEY: 'sb_secret_test',
};
const RPC = 'https://project.supabase.co/rest/v1/rpc/request_testing';

const post = (body: unknown, method = 'POST') =>
  new Request('https://waymark.example/api/testing', {
    method,
    ...(method === 'POST' && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
const form = (over: Record<string, unknown> = {}) =>
  post({
    name: '  Sam ',
    email: ' Sam@Example.com ',
    learn: ' Arabic ',
    consent: true,
    hp_url: '',
    ...over,
  });

const answering = (answer: unknown, status = 200) =>
  vi.fn(async () => Response.json(answer, { status })) as unknown as typeof fetch &
    ReturnType<typeof vi.fn>;

describe('POST /api/testing (ADR 0060)', () => {
  it('writes the trimmed, lowercased request with the secret key, to the project only', async () => {
    const fetchFn = answering('ok');
    const res = await handle(form(), ENV, fetchFn);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(RPC);
    expect(JSON.parse(String(init.body))).toEqual({
      p_name: 'Sam',
      p_email: 'sam@example.com',
      p_learn: 'Arabic',
    });
    expect((init.headers as Record<string, string>).apikey).toBe('sb_secret_test');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('refuses a body declared too big before reading it (#735)', async () => {
    const fetchFn = answering('ok');
    const big = new Request('https://waymark.example/api/testing', {
      method: 'POST',
      headers: { 'Content-Length': '5000' },
      body: await form().text(),
    });
    expect((await handle(big, ENV, fetchFn)).status).toBe(400);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('sends no "learn" when it is left empty or missing', async () => {
    for (const learn of ['', '  ', undefined]) {
      const fetchFn = answering('ok');
      await handle(form({ learn }), ENV, fetchFn);
      const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
      expect(JSON.parse(String(init.body)).p_learn).toBeNull();
    }
  });

  it('answers a repeat email exactly like a new one, and 429 when the day is full', async () => {
    const dup = await handle(form(), ENV, answering('duplicate'));
    expect(dup.status).toBe(200);
    expect(await dup.json()).toEqual({ ok: true });
    const full = await handle(form(), ENV, answering('full'));
    expect(full.status).toBe(429);
    expect(await full.json()).toEqual({ error: 'full' });
  });

  it('answers 502 for an unknown answer, a refusal, a network failure and a timeout', async () => {
    const down = vi.fn(async () => {
      throw new Error('boom');
    }) as unknown as typeof fetch;
    const slow = vi.fn(async () => {
      throw new DOMException('timed out', 'TimeoutError');
    }) as unknown as typeof fetch;
    for (const fetchFn of [answering('surprise'), answering({ message: 'no' }, 500), down, slow]) {
      const res = await handle(form(), ENV, fetchFn);
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: 'failed' });
    }
  });

  it('refuses other methods, and answers 503 when not set up', async () => {
    const fetchFn = answering('ok');
    expect((await handle(post('', 'GET'), ENV, fetchFn)).status).toBe(405);
    expect((await handle(form(), {}, fetchFn)).status).toBe(503);
    expect((await handle(form(), { VITE_SUPABASE_URL: 'https://x.co' }, fetchFn)).status).toBe(503);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('a filled honeypot looks like success and writes nothing', async () => {
    const fetchFn = answering('ok');
    const res = await handle(form({ hp_url: 'http://spam.example' }), ENV, fetchFn);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('refuses a bad request with 400 and writes nothing', async () => {
    const fetchFn = answering('ok');
    const bad: unknown[] = [
      '{nope',
      '[]',
      'null',
      form({ name: '   ' }),
      form({ name: 'x'.repeat(81) }),
      form({ name: 7 }),
      form({ email: 'not-an-email' }),
      form({ email: `${'a'.repeat(250)}@b.co` }),
      form({ learn: 'x'.repeat(301) }),
      form({ learn: 5 }),
      form({ consent: false }),
      form({ consent: 'true' }),
      form({ consent: undefined }),
      form({ pad: 'x'.repeat(2_000) }),
    ];
    for (const b of bad) {
      const res = await handle(b instanceof Request ? b : post(b), ENV, fetchFn);
      expect(res.status, JSON.stringify(b)).toBe(400);
      expect(await res.json()).toEqual({ error: 'bad-request' });
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('accepts the limits exactly', async () => {
    const fetchFn = answering('ok');
    const email = `${'a'.repeat(249)}@b.co`;
    expect(email.length).toBe(254);
    const res = await handle(
      form({ name: 'x'.repeat(80), learn: 'y'.repeat(300), email }),
      ENV,
      fetchFn,
    );
    expect(res.status).toBe(200);
  });

  it('accepts Arabic at the limits: the byte cap leaves room for two-byte letters', async () => {
    const fetchFn = answering('ok');
    const email = `${'a'.repeat(249)}@b.co`;
    const res = await handle(
      form({ name: 'م'.repeat(80), learn: 'ع'.repeat(300), email }),
      ENV,
      fetchFn,
    );
    expect(res.status).toBe(200);
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it('a honeypot filled with a non-string also looks like success and writes nothing', async () => {
    for (const hp_url of [true, 1]) {
      const fetchFn = answering('ok');
      const res = await handle(form({ hp_url }), ENV, fetchFn);
      expect(await res.json()).toEqual({ ok: true });
      expect(fetchFn).not.toHaveBeenCalled();
    }
  });
});

it('the page’s email check is the server’s', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const server = /^const EMAIL = (\/.*\/);$/m.exec(read('../api/testing.ts'))?.[1];
  expect(server).toBeDefined();
  expect(read('../public/welcome-form.js')).toContain(`${server}.test(`);
});
