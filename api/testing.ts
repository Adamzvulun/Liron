/**
 * "Join the private testing" (Phase 16.7, ADR 0060): the landing page's sign-up form. It writes a
 * name and an email to `testing_requests` so Adam can invite the person; no email is sent.
 *
 * POST /api/testing, JSON `{ name, email, learn?, consent: true, hp_url }`. `hp_url` is a hidden
 * honeypot: a bot fills it, and gets `{ ok: true }` with nothing written. Answers `{ ok: true }`
 * (a repeat email too, so the list can't be probed) or `{ error }`.
 *
 * The cap (50 new rows a day, table-wide) and the duplicate check live in the database
 * (`request_testing`), not here. Needs `SUPABASE_SECRET_KEY` (server-only), sent only to the
 * project's own URL. Nothing the person typed is logged or echoed.
 *
 * Self-contained on purpose, like api/join.ts: Vercel compiles this file on its own.
 */

export interface Env {
  VITE_SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
}

export type TestingFailure = 'method' | 'bad-request' | 'not-set-up' | 'full' | 'failed';

const STATUS: Record<TestingFailure, number> = {
  method: 405,
  'bad-request': 400,
  'not-set-up': 503,
  full: 429,
  failed: 502,
};

const MAX_BODY = 2_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
const fail = (error: TestingFailure) => json({ error }, STATUS[error]);

/** The handler, with its environment and `fetch` passed in so tests can fake both. */
export async function handle(
  request: Request,
  env: Env,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  if (request.method !== 'POST') return fail('method');

  let body: Record<string, unknown>;
  try {
    if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY) return fail('bad-request');
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY) return fail('bad-request');
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail('bad-request');
    body = parsed as Record<string, unknown>;
  } catch {
    return fail('bad-request');
  }
  // A bot filled the hidden field: look pleased, write nothing.
  if (body.hp_url !== undefined && body.hp_url !== '') return json({ ok: true });

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const learn = typeof body.learn === 'string' ? body.learn.trim() : '';
  if (
    name.length < 1 ||
    name.length > 80 ||
    !EMAIL.test(email) ||
    email.length > 254 ||
    (body.learn !== undefined && typeof body.learn !== 'string') ||
    learn.length > 300 ||
    body.consent !== true
  )
    return fail('bad-request');

  const { VITE_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = env;
  if (!url || !key) return fail('not-set-up');

  try {
    const res = await fetchFn(`${url}/rest/v1/rpc/request_testing`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_name: name, p_email: email, p_learn: learn || null }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return fail('failed');
    const answer: unknown = await res.json();
    // A repeat email looks like a new one, so no one can ask who is on the list.
    if (answer === 'ok' || answer === 'duplicate') return json({ ok: true });
    if (answer === 'full') return fail('full');
    return fail('failed');
  } catch {
    return fail('failed');
  }
}

export default {
  fetch: (request: Request) => handle(request, process.env),
};
