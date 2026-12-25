import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// What supabase.test.ts doesn't hold, and what loading parts late adds (#1063).

const URL_ = 'https://abcdref.supabase.co';
const NAME = 'sb-abcdref-auth-token';
const session = (n: number, expiresIn = 3600) => ({
  access_token: `x.${btoa(JSON.stringify({ sub: 'adam', n }))}.y`,
  refresh_token: `refresh-${n}`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + expiresIn,
  user: { id: 'adam' },
});

let stored: Map<string, string>;
const fetched = vi.fn<typeof fetch>();
const reload = vi.fn();

async function load() {
  vi.resetModules();
  const { supabase } = await import('./supabase.ts');
  if (!supabase) throw new Error('no client');
  return supabase;
}
let db: Awaited<ReturnType<typeof load>>;
const open = async () => (db = await load());
const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  stored = new Map();
  vi.stubEnv('VITE_SUPABASE_URL', URL_);
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
    removeItem: (k: string) => void stored.delete(k),
  });
  fetched
    .mockReset()
    .mockImplementation(async (input) =>
      answer(String(input).includes('/auth/v1/token') ? session(1) : []),
    );
  vi.stubGlobal('fetch', fetched);
  vi.doMock('../staleTab.ts', () => ({ reloadIfStale: reload }));
});

afterEach(async () => {
  await db.auth.stopAutoRefresh();
  vi.doUnmock('../staleTab.ts');
  vi.doUnmock('@supabase/storage-js');
  vi.doUnmock('@supabase/realtime-js');
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('renews a sign-in that is about to run out, with nothing asking for it', async () => {
  stored.set(NAME, JSON.stringify(session(0, 60)));
  await open();
  await vi.waitFor(() =>
    expect(String(fetched.mock.calls[0]?.[0])).toContain('grant_type=refresh_token'),
  );
});

it('tries a failed read again, and sets no time limit on it', async () => {
  fetched.mockResolvedValueOnce(answer({}, 503));
  await open();
  const { error } = await db.from('profiles').select('*');
  expect(fetched.mock.calls).toHaveLength(2);
  expect(error).toBeNull();
  expect(fetched.mock.calls.map(([, init]) => init?.signal)).toEqual([undefined, undefined]);
});

it('gives the live part, loaded after a renewal, the new token; and only one of it', async () => {
  stored.set(NAME, JSON.stringify(session(0)));
  await open();
  await db.auth.refreshSession();
  const [live, again] = await Promise.all([db.live(), db.live()]);
  expect(again).toBe(live);
  await live.setAuth();
  expect(live).toMatchObject({ accessTokenValue: session(1).access_token });
});

/** The part's file fails to load the first time, and loads the next. */
function failsOnce(name: string, part: object) {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  let tries = 0;
  vi.doMock(name, () => {
    if (++tries === 1) throw new Error('the file is gone');
    return part;
  });
}

it('asks again for file storage that didn’t load, and never reloads a lesson for it', async () => {
  failsOnce('@supabase/storage-js', { StorageClient: Object });
  await open();
  await expect(db.files()).rejects.toThrow();
  await expect(db.files()).resolves.toBeDefined();
  expect(reload).not.toHaveBeenCalled();
});

it('asks again for a live part that didn’t load, and tells the stale-tab reload', async () => {
  const setAuth = vi.fn();
  failsOnce('@supabase/realtime-js', {
    RealtimeClient: vi.fn(function () {
      return { setAuth };
    }),
  });
  await open();
  await expect(db.live()).rejects.toThrow();
  expect(reload).toHaveBeenCalledOnce();
  await expect(db.live()).resolves.toBeDefined();
  // Told of the sign-in as it stands (signed out here), so an open line never keeps an old one.
  await vi.waitFor(() => expect(setAuth).toHaveBeenCalledWith(undefined));
});

// A dropped wire's key presses are posted over HTTP by realtime-js: that way out is guarded too.
it('posts nothing over HTTP from the live part once the page is another account’s', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('window', { location: { assign: vi.fn() } });
  stored.set(NAME, JSON.stringify(session(0)));
  await open();
  const live = await db.live();
  await live.setAuth();
  const { isPageAccount } = await import('./pageAccount.ts');
  isPageAccount('someone-else');
  await live.channel('wire:a:b').send({ type: 'broadcast', event: 'key', payload: {} });
  expect(fetched).not.toHaveBeenCalled();
});
