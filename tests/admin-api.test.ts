import { describe, expect, it, vi } from 'vitest';
import { handle, type Env } from '../api/admin.ts';

// Accept in the admin dashboard (ADR 0066): api/admin.ts against a fake Supabase.

const ENV: Env = {
  VITE_SUPABASE_URL: 'https://project.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  SUPABASE_SECRET_KEY: 'sb_secret_test',
};
const ID = '11111111-2222-3333-4444-555555555555';
const NEW = '00000000-0000-0000-0000-0000000000c3';

const post = (body: unknown, token: string | null = 'caller-token', raw = false) =>
  new Request('https://waymark.example/api/admin', {
    method: 'POST',
    ...(token && { headers: { Authorization: `Bearer ${token}` } }),
    body: raw ? String(body) : JSON.stringify(body),
  });
const accept = () => post({ action: 'accept', id: ID });

/** A fake Supabase: each path answers from `answers`, and every call is recorded. */
function supabase(answers: Record<string, () => Response | Promise<Response>>) {
  const calls: {
    path: string;
    method: string;
    body: unknown;
    headers: Record<string, string>;
    signal?: AbortSignal | null;
  }[] = [];
  const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const path = String(url).replace('https://project.supabase.co', '');
    calls.push({
      path,
      method: init?.method ?? 'GET',
      body: init?.body ? (JSON.parse(String(init.body)) as unknown) : null,
      headers: init?.headers as Record<string, string>,
      signal: init?.signal,
    });
    const answer =
      answers[
        path.split('?')[0] + (path.includes('testing_requests') ? `|${init?.method ?? 'GET'}` : '')
      ];
    if (!answer) throw new Error(`unexpected ${path}`);
    return answer();
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}
const ok = (body: unknown) => () => Response.json(body);
const happy = {
  '/rest/v1/rpc/is_admin': ok(true),
  '/rest/v1/testing_requests|GET': ok([{ email: 'dana@example.com' }]),
  '/auth/v1/invite': ok({ id: NEW }),
  '/rest/v1/testing_requests|DELETE': () => new Response(null, { status: 204 }),
  '/rest/v1/rpc/admin_log': () => new Response(null, { status: 204 }),
};
const names = (calls: { path: string; method: string }[]) =>
  calls.map((c) => `${c.method} ${c.path.split('?')[0]}`);

describe('POST /api/admin accept (ADR 0066)', () => {
  it('invites, then deletes, then logs the domain only', async () => {
    const { calls, fetchFn } = supabase(happy);
    const res = await handle(accept(), ENV, fetchFn);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(names(calls)).toEqual([
      'POST /rest/v1/rpc/is_admin',
      'GET /rest/v1/testing_requests',
      'POST /auth/v1/invite',
      'DELETE /rest/v1/testing_requests',
      'POST /rest/v1/rpc/admin_log',
    ]);
    expect(calls[0]?.headers).toMatchObject({
      apikey: 'sb_publishable_test',
      Authorization: 'Bearer caller-token',
    });
    expect(calls[2]?.path).toBe('/auth/v1/invite?redirect_to=https%3A%2F%2Fwaymark.example');
    expect(calls[2]?.body).toEqual({ email: 'dana@example.com' });
    expect(calls[4]?.headers.Authorization).toBe('Bearer caller-token');
    expect(calls[4]?.body).toEqual({ p_action: 'accept', p_target: NEW, p_note: 'example.com' });
    expect(JSON.stringify(calls[4])).not.toContain('dana');
    for (const c of calls) expect(c.signal).toBeInstanceOf(AbortSignal);
  });

  it('answers 401 without a token, and calls nothing', async () => {
    const { calls, fetchFn } = supabase(happy);
    expect((await handle(post({ action: 'accept', id: ID }, null), ENV, fetchFn)).status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('answers 403 to a non-admin, with no call using the secret key', async () => {
    const { calls, fetchFn } = supabase({ ...happy, '/rest/v1/rpc/is_admin': ok(false) });
    expect((await handle(accept(), ENV, fetchFn)).status).toBe(403);
    expect(names(calls)).toEqual(['POST /rest/v1/rpc/is_admin']);
    expect(JSON.stringify(calls)).not.toContain('sb_secret_test');
  });

  it('answers 404 to a repeat of the same id, and sends no second email', async () => {
    const { calls, fetchFn } = supabase({ ...happy, '/rest/v1/testing_requests|GET': ok([]) });
    expect((await handle(accept(), ENV, fetchFn)).status).toBe(404);
    expect(names(calls)).not.toContain('POST /auth/v1/invite');
  });

  it('says already when the address has an account, and still clears the row', async () => {
    const { calls, fetchFn } = supabase({
      ...happy,
      '/auth/v1/invite': () => Response.json({ error_code: 'email_exists' }, { status: 422 }),
    });
    const res = await handle(accept(), ENV, fetchFn);
    expect(await res.json()).toEqual({ already: true });
    expect(names(calls)).toContain('DELETE /rest/v1/testing_requests');
    expect(calls.at(-1)?.body).toMatchObject({ p_action: 'accept', p_target: null });
  });

  it('keeps the row and answers 502 when the invite is refused', async () => {
    const { calls, fetchFn } = supabase({
      ...happy,
      '/auth/v1/invite': () =>
        Response.json({ error_code: 'over_email_send_rate_limit' }, { status: 429 }),
    });
    expect((await handle(accept(), ENV, fetchFn)).status).toBe(502);
    expect(names(calls)).not.toContain('DELETE /rest/v1/testing_requests');
  });

  it('keeps the row and answers 504 when the invite times out', async () => {
    const { calls, fetchFn } = supabase({
      ...happy,
      '/auth/v1/invite': () => {
        throw new DOMException('timed out', 'TimeoutError');
      },
    });
    expect((await handle(accept(), ENV, fetchFn)).status).toBe(504);
    expect(names(calls)).not.toContain('DELETE /rest/v1/testing_requests');
  });

  it('answers ok when the delete or the log fails after the invite is sent', async () => {
    const { fetchFn } = supabase({
      ...happy,
      '/rest/v1/testing_requests|DELETE': () => {
        throw new Error('down');
      },
      '/rest/v1/rpc/admin_log': () => new Response('no', { status: 500 }),
    });
    const res = await handle(accept(), ENV, fetchFn);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('never takes an address from the body', async () => {
    const { calls, fetchFn } = supabase(happy);
    await handle(post({ action: 'accept', id: ID, email: 'victim@evil.test' }), ENV, fetchFn);
    expect(JSON.stringify(calls)).not.toContain('victim');
    expect(calls[2]?.body).toEqual({ email: 'dana@example.com' });
    const only = supabase(happy);
    expect(
      (await handle(post({ action: 'accept', email: 'v@evil.test' }), ENV, only.fetchFn)).status,
    ).toBe(400);
  });

  it('refuses a bad id, a bad action, junk and a method other than POST', async () => {
    const { calls, fetchFn } = supabase(happy);
    for (const b of [{ action: 'accept', id: 'x' }, { action: 'frob', id: ID }, [ID]])
      expect((await handle(post(b), ENV, fetchFn)).status).toBe(400);
    expect((await handle(post('{nope', 'caller-token', true), ENV, fetchFn)).status).toBe(400);
    expect(
      (await handle(new Request('https://waymark.example/api/admin'), ENV, fetchFn)).status,
    ).toBe(405);
    expect(calls).toHaveLength(0);
  });

  it('refuses a body that is too big, declared or not', async () => {
    const { calls, fetchFn } = supabase(happy);
    const big = post({ action: 'accept', id: ID, pad: 'x'.repeat(3000) });
    expect((await handle(big, ENV, fetchFn)).status).toBe(400);
    const declared = new Request('https://waymark.example/api/admin', {
      method: 'POST',
      headers: { Authorization: 'Bearer t', 'Content-Length': '5000' },
      body: JSON.stringify({ action: 'accept', id: ID }),
    });
    expect((await handle(declared, ENV, fetchFn)).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('answers 503 when a key is missing', async () => {
    const { fetchFn } = supabase(happy);
    expect(
      (await handle(accept(), { ...ENV, SUPABASE_SECRET_KEY: undefined }, fetchFn)).status,
    ).toBe(503);
  });
});

// Switch a player's access off and on, and delete an account (#851).
const USER = '99999999-8888-7777-6666-555555555555';
const ME = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const mgmt = {
  '/rest/v1/rpc/is_admin': ok(true),
  '/auth/v1/user': ok({ id: ME }),
  '/rest/v1/admins': ok([]),
  [`/auth/v1/admin/users/${USER}`]: ok({ id: USER }),
  '/rest/v1/rpc/admin_log': () => new Response(null, { status: 204 }),
};

describe('POST /api/admin ban, unban and delete (#851)', () => {
  it.each([
    ['ban', 'PUT', { ban_duration: '876000h' }],
    ['unban', 'PUT', { ban_duration: 'none' }],
    ['delete', 'DELETE', { should_soft_delete: false }],
  ])('%s hits its endpoint once with the secret key, then logs', async (action, method, body) => {
    const { calls, fetchFn } = supabase(mgmt);
    const res = await handle(post({ action, user: USER }), ENV, fetchFn);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(names(calls)).toEqual([
      'POST /rest/v1/rpc/is_admin',
      'GET /auth/v1/user',
      'GET /rest/v1/admins',
      `${method} /auth/v1/admin/users/${USER}`,
      'POST /rest/v1/rpc/admin_log',
    ]);
    // Who is asking comes from the caller's own token; the admins list needs the secret key.
    expect(calls[1]?.headers.Authorization).toBe('Bearer caller-token');
    expect(calls[2]?.headers.Authorization).toBe('Bearer sb_secret_test');
    expect(calls[3]?.headers.Authorization).toBe('Bearer sb_secret_test');
    expect(calls[3]?.body).toEqual(body);
    expect(calls[4]?.headers.Authorization).toBe('Bearer caller-token');
    expect(calls[4]?.body).toEqual({ p_action: action, p_target: USER, p_note: '' });
  });

  it.each(['ban', 'unban', 'delete'])(
    '%s answers 403 to a non-admin, with no secret key',
    async (action) => {
      const { calls, fetchFn } = supabase({ ...mgmt, '/rest/v1/rpc/is_admin': ok(false) });
      expect((await handle(post({ action, user: USER }), ENV, fetchFn)).status).toBe(403);
      expect(names(calls)).toEqual(['POST /rest/v1/rpc/is_admin']);
    },
  );

  it.each(['ban', 'unban', 'delete'])('%s refuses the caller themself', async (action) => {
    const { calls, fetchFn } = supabase(mgmt);
    const res = await handle(post({ action, user: ME }), ENV, fetchFn);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'protected' });
    expect(names(calls).filter((c) => c.includes('admin/users'))).toEqual([]);
  });

  it.each(['ban', 'unban', 'delete'])('%s refuses any other listed admin', async (action) => {
    const { calls, fetchFn } = supabase({
      ...mgmt,
      '/rest/v1/admins': ok([{ user_id: USER }]),
    });
    const res = await handle(post({ action, user: USER }), ENV, fetchFn);
    expect(res.status).toBe(403);
    expect(names(calls).filter((c) => c.includes('admin/users'))).toEqual([]);
    expect(names(calls)).not.toContain('POST /rest/v1/rpc/admin_log');
  });

  it("refuses when the caller's own id cannot be read", async () => {
    const { calls, fetchFn } = supabase({
      ...mgmt,
      '/auth/v1/user': () => new Response('x', { status: 401 }),
    });
    expect((await handle(post({ action: 'ban', user: USER }), ENV, fetchFn)).status).toBe(502);
    expect(names(calls).filter((c) => c.includes('admin/users'))).toEqual([]);
  });

  it('refuses when the admins list cannot be read', async () => {
    const { calls, fetchFn } = supabase({
      ...mgmt,
      '/rest/v1/admins': () => new Response('no', { status: 500 }),
    });
    expect((await handle(post({ action: 'delete', user: USER }), ENV, fetchFn)).status).toBe(502);
    expect(names(calls).filter((c) => c.includes('admin/users'))).toEqual([]);
  });

  it('answers 404 for a missing user and logs nothing', async () => {
    const { calls, fetchFn } = supabase({
      ...mgmt,
      [`/auth/v1/admin/users/${USER}`]: () =>
        Response.json({ error_code: 'user_not_found' }, { status: 404 }),
    });
    for (const action of ['delete', 'ban']) {
      const res = await handle(post({ action, user: USER }), ENV, fetchFn);
      expect(res.status).toBe(404);
    }
    expect(names(calls)).not.toContain('POST /rest/v1/rpc/admin_log');
  });

  it('answers ok when the log fails after the action', async () => {
    const { fetchFn } = supabase({
      ...mgmt,
      '/rest/v1/rpc/admin_log': () => new Response('x', { status: 500 }),
    });
    expect((await handle(post({ action: 'delete', user: USER }), ENV, fetchFn)).status).toBe(200);
  });

  it('refuses a bad uuid, or an id sent instead of user, before any call', async () => {
    const { calls, fetchFn } = supabase(mgmt);
    for (const b of [
      { action: 'ban', user: 'x' },
      { action: 'delete', id: USER },
      { action: 'ban' },
    ])
      expect((await handle(post(b), ENV, fetchFn)).status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});
