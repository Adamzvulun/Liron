import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// What the app's database client must keep doing, whatever it is built from (#1062, #1063).
// A player who signed in before a change to it stays signed in after it.

const URL_ = 'https://abcdref.supabase.co';
const KEY = 'sb_publishable_test';
const NAME = 'sb-abcdref-auth-token';

const jwt = (sub: string, n = 0) => `x.${btoa(JSON.stringify({ sub, n }))}.y`;
const session = (n = 0, expiresIn = 3600) => ({
  access_token: jwt('adam', n),
  refresh_token: `refresh-${n}`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + expiresIn,
  user: { id: 'adam', email: 'adam@example.com' },
});

let stored: Map<string, string>;
let calls: { url: string; method: string; headers: Headers }[];

/** The app's client, loaded afresh as a reload of the page does. */
async function load() {
  vi.resetModules();
  const { supabase } = await import('./supabase.ts');
  if (!supabase) throw new Error('no client');
  return supabase;
}
let db: Awaited<ReturnType<typeof load>>;
const open = async () => (db = await load());

beforeEach(() => {
  stored = new Map();
  calls = [];
  vi.stubEnv('VITE_SUPABASE_URL', URL_);
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', KEY);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
    removeItem: (k: string) => void stored.delete(k),
    key: (n: number) => [...stored.keys()][n] ?? null,
    get length() {
      return stored.size;
    },
  });
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, method: init?.method ?? 'GET', headers: new Headers(init?.headers) });
    let body: unknown = [];
    if (url.includes('/auth/v1/token')) body = session(1);
    else if (url.includes('/auth/v1/user')) body = session().user;
    else if (url.includes('/storage/v1/')) body = { signedURL: '/object/sign/private-media/a' };
    return new Response(JSON.stringify(body), {
      headers: { 'Content-Type': 'application/json' },
    });
  });
});

afterEach(async () => {
  await db?.auth.stopAutoRefresh();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const sent = (part: string) => {
  const c = calls.find((x) => x.url.includes(part));
  if (!c) throw new Error(`nothing sent to ${part}`);
  return { apikey: c.headers.get('apikey'), authorization: c.headers.get('Authorization') };
};
const signed = (token: string) => ({ apikey: KEY, authorization: `Bearer ${token}` });
const askAll = async () => {
  await db.from('profiles').select('*');
  await db.rpc('can_invite');
  await (await db.files()).from('private-media').createSignedUrl('a.mp3', 60);
};
const PARTS = ['/rest/v1/profiles', '/rest/v1/rpc/can_invite', '/storage/v1/'];

describe('a kept sign-in', () => {
  it.each([
    [URL_, NAME],
    ['http://127.0.0.1:54321', 'sb-127-auth-token'],
  ])('under the name it had before is still signed in after a reload (%s)', async (url, name) => {
    vi.stubEnv('VITE_SUPABASE_URL', url);
    stored.set(name, JSON.stringify(session()));
    await open();
    const { data } = await db.auth.getSession();
    expect(data.session?.access_token).toBe(session().access_token);
    expect(JSON.parse(stored.get(name) ?? 'null')).toMatchObject({ refresh_token: 'refresh-0' });
    expect([...stored.keys()]).toEqual([name]);
  });

  it('every data and file call carries the key and the player’s token', async () => {
    stored.set(NAME, JSON.stringify(session()));
    await open();
    await askAll();
    for (const part of PARTS) expect(sent(part)).toEqual(signed(session().access_token));
  });

  it('signed out, the key stands in for the token', async () => {
    await open();
    await askAll();
    for (const part of PARTS) expect(sent(part)).toEqual(signed(KEY));
  });

  it('a session that has run out is renewed before the first call', async () => {
    stored.set(NAME, JSON.stringify(session(0, -60)));
    await open();
    await db.from('profiles').select('*');
    expect(calls[0]?.url).toBe(`${URL_}/auth/v1/token?grant_type=refresh_token`);
    expect(sent('/auth/v1/token')).toEqual(signed(KEY));
    expect(sent('/rest/v1/profiles')).toEqual(signed(session(1).access_token));
    expect(stored.get(NAME)).toContain('refresh-1');
  });

  it('no call leaves signed for another account than the page’s', async () => {
    const assign = vi.fn();
    vi.stubGlobal('window', { location: { assign } });
    stored.set(NAME, JSON.stringify(session()));
    await open();
    const { isPageAccount } = await import('./pageAccount.ts');
    isPageAccount('someone-else');
    const { error } = await db.rpc('can_invite');
    expect(error?.message).toContain('another account');
    await db.from('profiles').insert({});
    await (await db.files()).from('private-media').createSignedUrl('a.mp3', 60);
    await db.auth.updateUser({ password: 'x' });
    expect(calls).toEqual([]);
    expect(assign).toHaveBeenCalledWith('/');
  });
});

describe('an emailed link', () => {
  it('signs in from the address’s fragment, stored under the same name', async () => {
    const link = `access_token=${jwt('adam')}&refresh_token=r&expires_in=3600&token_type=bearer`;
    vi.stubGlobal('window', {
      location: new URL(`https://app.example/#${link}&type=invite`),
      history: { state: null, replaceState: () => {} },
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal('document', { visibilityState: 'visible' });
    await open();
    const { data } = await db.auth.getSession();
    expect(data.session?.access_token).toBe(jwt('adam'));
    expect(stored.get(NAME)).toContain(jwt('adam'));
  });

  /** A page opened by a link, and what it writes over its history entry's address. */
  const byLink = async () => {
    const href = `https://app.example/?a=1#access_token=${jwt('adam')}&refresh_token=r&expires_in=3600&token_type=bearer&type=invite`;
    const written = vi.fn();
    vi.stubGlobal('window', {
      location: new URL(href),
      history: {
        state: { kept: true },
        // The mark of `openedByLink` names no address.
        replaceState: (state: unknown, _: string, url?: string) => url && written(state, url),
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal('document', { visibilityState: 'visible' });
    await open();
    await db.auth.getSession(); // the link has been taken in, or refused
    return written;
  };

  it('is written over in its history entry once the service knows its token (#1894)', async () => {
    const written = await byLink();
    expect(written.mock.calls).toEqual([[{ kept: true }, 'https://app.example/?a=1#']]);
    // The same token on another request, and another token’s answer, write nothing.
    written.mockClear();
    await db.auth.updateUser({ password: 'x' });
    await db.auth.getUser(jwt('someone-else'));
    await db.auth.signOut();
    expect(calls.map((c) => c.method)).toEqual(['GET', 'PUT', 'GET', 'POST']);
    expect(written).not.toHaveBeenCalled();
  });

  it.each([
    ['a busy service', () => new Response('{}', { status: 503 })],
    [
      'an answer that breaks off',
      () => new Response(new ReadableStream({ pull: (c) => c.error(new Error('cut')) })),
    ],
    ['no connection', () => Promise.reject(new TypeError('offline'))],
  ])('stays in the address after %s, for a reload (#1894)', async (_, answer) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const asked = vi.fn(answer);
    vi.stubGlobal('fetch', asked);
    const written = await byLink();
    expect(asked).toHaveBeenCalled();
    expect(written).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  /** What the sign-in page would say of the link the page opened by (#1917). */
  const unchecked = async () => (await import('./linkError.ts')).linkUnchecked?.();

  it.each([
    [429, 'busy'],
    [503, 'busy'],
    [403, ''],
    [200, ''],
  ])('says of a check answered %i: “%s” (#1917)', async (status, why) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const asked = vi.fn(async () => new Response(JSON.stringify(session().user), { status }));
    vi.stubGlobal('fetch', asked);
    await byLink();
    expect(asked).toHaveBeenCalled();
    expect(await unchecked()).toBe(why);
    vi.restoreAllMocks();
  });

  const atGate = async () => (await import('./linkError.ts')).gateLinkError();

  it.each([
    [401, 'bad_jwt'],
    [403, 'session_not_found'],
  ])(
    'refused with %i signed out, is said on the sign-in page and dropped',
    async (status, code) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const asked = vi.fn(async () => new Response(JSON.stringify({ code }), { status }));
      vi.stubGlobal('fetch', asked);
      const written = await byLink();
      expect(asked).toHaveBeenCalled();
      expect(await atGate()).toBe('That email link has expired. Ask for a new one.');
      expect(written.mock.calls).toEqual([[{ kept: true }, 'https://app.example/?a=1#']]);
      vi.restoreAllMocks();
    },
  );

  it('refused behind a sign-in, says nothing and stays as it was', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    stored.set(NAME, JSON.stringify(session()));
    const asked = vi.fn(async () => new Response('{"code":"bad_jwt"}', { status: 403 }));
    vi.stubGlobal('fetch', asked);
    const written = await byLink();
    expect(asked).toHaveBeenCalled();
    expect(await atGate()).toBe('');
    expect(written).not.toHaveBeenCalled();
    expect(stored.has(NAME)).toBe(true);
    vi.restoreAllMocks();
  });

  it('gives up on a check with no answer in time, and says so (#1917)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    vi.stubGlobal(
      'fetch',
      (_: unknown, init?: RequestInit) =>
        new Promise((_, refuse) => {
          init?.signal?.addEventListener('abort', () => refuse(new Error('aborted')));
        }),
    );
    const opened = byLink();
    await vi.waitFor(() => expect(timeout).toHaveBeenCalledWith(10_000));
    limit.abort();
    expect(await opened).not.toHaveBeenCalled();
    expect(await unchecked()).toBe('offline');
    vi.restoreAllMocks();
  });

  it('sets no time limit on the check behind a sign-in (#1917)', async () => {
    stored.set(NAME, JSON.stringify(session()));
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    await byLink();
    expect(calls.some((c) => c.url.endsWith('/auth/v1/user'))).toBe(true);
    expect(timeout).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('drops the unchecked link once a password signs in, not on a wrong one (#1917)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let right = false;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) =>
      String(input).includes('/auth/v1/user')
        ? new Response('{}', { status: 503 })
        : new Response(JSON.stringify(session(1)), { status: right ? 200 : 400 }),
    );
    const written = await byLink();
    const signIn = () => db.auth.signInWithPassword({ email: 'adam@example.com', password: 'p' });
    await signIn();
    expect(written).not.toHaveBeenCalled();
    right = true;
    await signIn();
    expect(written.mock.calls).toEqual([[{ kept: true }, 'https://app.example/?a=1#']]);
    vi.restoreAllMocks();
  });

  // A link whose check failed stays in history: a reload opens it again (#1797).
  it('asks no more when its history entry is met again after the password is set', async () => {
    const hash = `#access_token=${jwt('adam')}&refresh_token=r&type=recovery`;
    let state: unknown = null;
    vi.stubGlobal('window', {
      location: { hash },
      history: {
        get state() {
          return state;
        },
        replaceState: (next: unknown) => void (state = next),
      },
    });
    const opened = async () => {
      vi.resetModules();
      return (await import('./supabase.ts')).openedByLink;
    };
    vi.stubEnv('VITE_SUPABASE_URL', ''); // no client: only the address is read here
    expect(await opened()).toBe(jwt('adam'));
    expect(await opened()).toBe(jwt('adam')); // reloaded before anything was saved
    stored.set('waymark-wants-password:adam', 'done');
    expect(await opened()).toBe('');
    state = null; // a new link, on an entry of its own
    expect(await opened()).toBe(jwt('adam'));
    expect(stored.has('waymark-wants-password:adam')).toBe(false);
  });
});

/** A socket that lets every channel join, and keeps what was sent. */
class Socket {
  static all: Socket[] = [];
  readyState = 0;
  sent: { topic: string; event: string; payload: { access_token?: string } }[] = [];
  onopen?: () => void;
  onmessage?: (m: { data: string }) => void;
  onclose?: () => void;
  constructor(readonly url: string) {
    Socket.all.push(this);
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.();
    });
  }
  send(data: string) {
    const [join, ref, topic, event, payload] = JSON.parse(data) as [
      string,
      string,
      string,
      string,
      { access_token?: string },
    ];
    this.sent.push({ topic, event, payload });
    if (event !== 'phx_join') return;
    const reply = [join, ref, topic, 'phx_reply', { status: 'ok', response: {} }];
    setTimeout(() => this.onmessage?.({ data: JSON.stringify(reply) }));
  }
  close() {
    this.readyState = 3;
  }
}

describe('the live connection', () => {
  it('goes to the ws address with the key, and carries each new token', async () => {
    Socket.all = [];
    vi.stubGlobal('WebSocket', Socket);
    stored.set(NAME, JSON.stringify(session()));
    await open();
    await db.auth.getSession();
    const live = await db.live();
    await live.setAuth();
    const channel = live.channel('wire:a:b', { config: { private: true } });
    const status = vi.fn();
    channel.subscribe(status);
    await vi.waitFor(() => expect(status.mock.calls[0]?.[0]).toBe('SUBSCRIBED'));
    const [socket] = Socket.all;
    if (!socket) throw new Error('no socket');
    expect(socket.url).toContain('wss://abcdref.supabase.co/realtime/v1/websocket?apikey=' + KEY);
    const told = (event: string) =>
      socket.sent.filter((m) => m.event === event).map((m) => m.payload.access_token);
    expect(told('phx_join')).toEqual([session().access_token]);
    // Renewed: the open line is told at once, or it is cut off when the old token runs out.
    await db.auth.refreshSession();
    await vi.waitFor(() => expect(told('access_token')).toContain(session(1).access_token));
    await db.auth.signOut({ scope: 'local' });
    await vi.waitFor(() => expect(told('access_token').at(-1)).toBe(KEY));
    await live.removeChannel(channel);
  });
});

it('hands an open line its own account’s token, never another’s (#1146)', async () => {
  stored.set(NAME, JSON.stringify(session()));
  await open();
  const { isPageAccount } = await import('./pageAccount.ts');
  isPageAccount('adam');
  const live = await db.live();
  const told = vi.spyOn(live, 'setAuth');
  /** The sign-in on the device changes: the token endpoint answers with `next`. */
  const renew = async (next: ReturnType<typeof session>) => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(next)));
    await db.auth.refreshSession();
  };
  await renew(session(2));
  expect(told).toHaveBeenLastCalledWith(session(2).access_token);
  const keeper = { ...session(3), access_token: jwt('keeper'), user: { id: 'keeper', email: 'k' } };
  await renew(keeper);
  expect(told).toHaveBeenLastCalledWith(KEY);
  await live.setAuth(); // as on a rejoin or a heartbeat
  expect(live).toMatchObject({ accessTokenValue: KEY });
  await db.auth.signOut({ scope: 'local' });
  expect(told).toHaveBeenLastCalledWith(undefined);
});
