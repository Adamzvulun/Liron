/**
 * The admin dashboard's actions that need the secret key (ADR 0066): Accept emails a request's
 * address the invite and clears the request; ban and unban switch a player's access off and on;
 * delete removes the account (as delete_my_account does: player tables cascade, and a trigger
 * deletes the testing request with that email).
 *
 * POST /api/admin, JSON `{ action: 'accept', id }` or `{ action: 'ban' | 'unban' | 'delete', user }`,
 * signed in with the admin's access token. Answers `{ ok: true }`, or `{ already: true }` when
 * that address already has an account. Errors answer `{ error }`.
 *
 * ban/unban/delete order: caller check, then who the caller is (`/auth/v1/user`), then refuse
 * 403 `protected` when the target is the caller or on the `admins` list, then the action
 * (404 `no-user` when Supabase has no such user), then the log. Five calls at most.
 *
 * The body never carries an address: the email comes from the `testing_requests` row, so a
 * stolen admin session can't use this to mail anyone. The caller must pass `is_admin()` (on the
 * admin list and a two-factor session), asked of Supabase with the caller's own token.
 *
 * Order: invite, then delete the row, then log. A failed invite keeps the row, so Accept can be
 * tried again. A failed delete or log after a sent invite still answers ok: an error would only
 * invite a retry, and a second click just re-sends the invite. Never logs the address or token.
 *
 * Time: five calls at 5 s each is 25 s, under the 30 s maxDuration in vercel.json.
 *
 * Self-contained on purpose: Vercel compiles this file on its own, so it imports nothing from
 * src/ (whose imports end in `.ts`).
 */

export interface Env {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
}

export type AdminFailure =
  | 'method'
  | 'bad-request'
  | 'signed-out'
  | 'not-admin'
  | 'not-set-up'
  | 'no-request'
  | 'protected'
  | 'no-user'
  | 'timeout'
  | 'failed';

const STATUS: Record<AdminFailure, number> = {
  method: 405,
  'bad-request': 400,
  'signed-out': 401,
  'not-admin': 403,
  'not-set-up': 503,
  'no-request': 404,
  protected: 403,
  'no-user': 404,
  timeout: 504,
  failed: 502,
};

const MAX_BODY = 2_000;
/**
 * Each call to Supabase; five of them must add up to less than the function's 30 s.
 * shortcut: 5 s is unmeasured (Supabase sends the mail by SMTP before it answers; Resend #844
 * isn't set up), so time one real Accept once #844 lands and set it from that.
 */
const TIMEOUT_MS = 5_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
const fail = (error: AdminFailure) => json({ error }, STATUS[error]);

/** The handler, with its environment and `fetch` passed in so tests can fake both. */
export async function handle(
  request: Request,
  env: Env,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  if (request.method !== 'POST') return fail('method');
  const token = /^Bearer (\S+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token) return fail('signed-out');
  const {
    VITE_SUPABASE_URL: url,
    VITE_SUPABASE_PUBLISHABLE_KEY: anon,
    SUPABASE_SECRET_KEY: key,
  } = env;
  if (!url || !anon || !key) return fail('not-set-up');

  let id = '';
  let action: string;
  let user = '';
  try {
    if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY) return fail('bad-request');
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY) return fail('bad-request');
    const body: unknown = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('bad-request');
    const { action: a, id: given, user: who } = body as Record<string, unknown>;
    const field = a === 'accept' ? given : a === 'ban' || a === 'unban' || a === 'delete' ? who : 0;
    if (typeof field !== 'string' || !UUID.test(field)) return fail('bad-request');
    action = a as string;
    if (a === 'accept') id = field.toLowerCase();
    else user = field.toLowerCase();
  } catch {
    return fail('bad-request');
  }

  const caller = {
    apikey: anon,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
  const secret = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
  const call = (path: string, init: RequestInit) =>
    fetchFn(`${url}${path}`, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });

  try {
    const admin = await call('/rest/v1/rpc/is_admin', {
      method: 'POST',
      headers: caller,
      body: '{}',
    });
    if (!admin.ok || (await admin.json().catch(() => null)) !== true) return fail('not-admin');

    if (action !== 'accept') {
      const me = await call('/auth/v1/user', { headers: caller });
      const mine = me.ok ? ((await me.json().catch(() => null)) as { id?: unknown } | null) : null;
      if (typeof mine?.id !== 'string') return fail('failed');
      if (mine.id.toLowerCase() === user) return fail('protected');
      const listed = await call(`/rest/v1/admins?user_id=eq.${user}&select=user_id`, {
        headers: secret,
      });
      const rows = listed.ok ? ((await listed.json().catch(() => null)) as unknown[] | null) : null;
      if (!Array.isArray(rows)) return fail('failed'); // can't tell: refuse
      if (rows.length) return fail('protected');
      // Same calls as auth-js's updateUserById and deleteUser (hard delete).
      const done =
        action === 'delete'
          ? await call(`/auth/v1/admin/users/${user}`, {
              method: 'DELETE',
              headers: secret,
              body: JSON.stringify({ should_soft_delete: false }),
            })
          : await call(`/auth/v1/admin/users/${user}`, {
              method: 'PUT',
              headers: secret,
              body: JSON.stringify({ ban_duration: action === 'ban' ? '876000h' : 'none' }),
            });
      if (done.status === 404) return fail('no-user');
      if (!done.ok) return fail('failed');
      await call('/rest/v1/rpc/admin_log', {
        method: 'POST',
        headers: caller,
        body: JSON.stringify({ p_action: action, p_target: user, p_note: '' }),
      }).catch(() => {});
      return json({ ok: true });
    }

    const read = await call(`/rest/v1/testing_requests?id=eq.${id}&select=email`, {
      headers: secret,
    });
    if (!read.ok) return fail('failed');
    const rows = (await read.json().catch(() => null)) as { email?: unknown }[] | null;
    const email = rows?.[0]?.email;
    if (typeof email !== 'string') return fail('no-request');

    let invited: Response;
    try {
      // The redirect goes as a query, as supabase-js's inviteUserByEmail sends redirectTo.
      invited = await call(
        `/auth/v1/invite?redirect_to=${encodeURIComponent(new URL(request.url).origin)}`,
        { method: 'POST', headers: secret, body: JSON.stringify({ email }) },
      );
    } catch {
      return fail('timeout');
    }
    let target: string | null = null;
    let already = false;
    if (invited.ok) {
      const user = (await invited.json().catch(() => ({}))) as { id?: unknown };
      if (typeof user.id === 'string') target = user.id;
    } else {
      const why = (await invited.json().catch(() => ({}))) as { error_code?: string };
      if (invited.status === 422 && why.error_code === 'email_exists') already = true;
      else return fail('failed');
    }

    // The invite is out (or not needed): what follows must not turn into an error.
    await call(`/rest/v1/testing_requests?id=eq.${id}`, {
      method: 'DELETE',
      headers: secret,
    }).catch(() => {});
    await call('/rest/v1/rpc/admin_log', {
      method: 'POST',
      headers: caller,
      body: JSON.stringify({
        p_action: 'accept',
        p_target: target,
        p_note: email.split('@')[1] ?? '',
      }),
    }).catch(() => {});
    return json(already ? { already: true } : { ok: true });
  } catch {
    return fail('failed');
  }
}

export default {
  fetch: (request: Request) => handle(request, process.env),
};
