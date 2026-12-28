import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
  type Session,
} from '@supabase/auth-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deviceStorage,
  endKept,
  forgetOther,
  isBehind,
  isSwitching,
  needsSignIn,
  readOther,
  savePassword,
  signOutHere,
  switched,
  switcher,
  TRY_AGAIN,
} from './accounts.ts';

const session = (id: string): Session =>
  ({ access_token: `a-${id}`, refresh_token: `r-${id}`, user: { id } }) as Session;

/** A client holding one session, like supabase-js: setSession replaces it, or fails and may end it. */
function fake(
  start: Session | null,
  refuses = new Set<string>(),
  fails: 'network' | 'throw' | 'banned' | null = null,
) {
  let now = start;
  const setSession = vi.fn(async (t: { access_token: string; refresh_token: string }) => {
    if (refuses.has(t.refresh_token)) {
      now = null; // a refused refresh ends the session in use too
      if (fails === 'throw') throw new Error('boom');
      const error =
        fails === 'network'
          ? new AuthRetryableFetchError('offline', 0)
          : fails === 'banned'
            ? new AuthApiError('banned', 403, 'user_banned')
            : new AuthApiError('refused', 400, 'refresh_token_not_found');
      return { data: { session: null, user: null }, error };
    }
    now = session(t.refresh_token.slice(2));
    return { data: { session: now, user: now.user }, error: null };
  });
  const client = { auth: { getSession: async () => ({ data: { session: now } }), setSession } };
  const become = (s: Session | null) => void (now = s);
  return { client: client as never, setSession, now: () => now, become };
}

const keptB = () =>
  localStorage.setItem(
    'waymark-other-account',
    JSON.stringify({
      userId: 'B',
      name: 'Keeper',
      access_token: 'a-B',
      refresh_token: 'r-B',
      from: 'A',
    }),
  );

const make = (userId: string, c: ReturnType<typeof fake>, name = 'Noam') => {
  const wipe = vi.fn(async () => {});
  const reload = vi.fn();
  return { s: switcher(c.client, userId, () => name, wipe, reload), wipe, reload };
};

const stored = new Map<string, string>();
beforeEach(() => {
  stored.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
    removeItem: (k: string) => void stored.delete(k),
    get length() {
      return stored.size;
    },
    key: (n: number) => [...stored.keys()][n] ?? null,
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('switching accounts (#925)', () => {
  it('switches both ways, keeping the account left behind', async () => {
    const c = fake(session('A'));
    // The keeper's account was kept earlier.
    localStorage.setItem(
      'waymark-other-account',
      JSON.stringify({ userId: 'B', name: 'Keeper', access_token: 'a-B', refresh_token: 'r-B' }),
    );
    const one = make('A', c);
    expect(one.s.other()).toEqual({ name: 'Keeper' });
    expect(await one.s.switchTo()).toBeNull();
    expect(c.now()?.user.id).toBe('B');
    expect(one.wipe).toHaveBeenCalledOnce();
    expect(one.reload).toHaveBeenCalledWith('/');
    expect(readOther()).toMatchObject({ userId: 'A', name: 'Noam', refresh_token: 'r-A' });

    const two = make('B', c, 'Keeper');
    expect(two.s.other()).toEqual({ name: 'Noam' });
    expect(await two.s.switchTo()).toBeNull();
    expect(c.now()?.user.id).toBe('A');
    expect(readOther()).toMatchObject({ userId: 'B', name: 'Keeper' });
    expect(isSwitching()).toBe(false);
  });

  it('offers nothing when none is kept or the kept one is the signed-in account', async () => {
    const c = fake(session('A'));
    expect(make('A', c).s.other()).toBeNull();
    localStorage.setItem(
      'waymark-other-account',
      JSON.stringify({ userId: 'A', name: 'Noam', access_token: 'x', refresh_token: 'y' }),
    );
    const m = make('A', c);
    expect(m.s.other()).toBeNull();
    expect(await m.s.switchTo()).toBe(needsSignIn('')); // a repeat tap on a stale one does nothing
    expect(c.setSession).not.toHaveBeenCalled();
    expect(m.reload).not.toHaveBeenCalled();
  });

  it('drops a kept account whose session fails to refresh, and puts yours back', async () => {
    const c = fake(session('A'), new Set(['r-B']));
    localStorage.setItem(
      'waymark-other-account',
      JSON.stringify({ userId: 'B', name: 'Keeper', access_token: 'a-B', refresh_token: 'r-B' }),
    );
    const m = make('A', c);
    expect(await m.s.switchTo()).toBe(needsSignIn('Keeper'));
    expect(readOther()).toBeNull();
    expect(c.now()?.user.id).toBe('A');
    expect(m.reload).not.toHaveBeenCalled();
    expect(m.wipe).not.toHaveBeenCalled();
    expect(isSwitching()).toBe(false);
  });

  it('drops a kept account the service bars (403), so it doesn’t ask to try again forever', async () => {
    const c = fake(session('A'), new Set(['r-B']), 'banned');
    keptB();
    expect(await make('A', c).s.switchTo()).toBe(needsSignIn('Keeper'));
    expect(readOther()).toBeNull();
  });

  it('forget removes the tokens', () => {
    localStorage.setItem(
      'waymark-other-account',
      JSON.stringify({ userId: 'B', name: 'K', access_token: 'a-B', refresh_token: 'r-B' }),
    );
    make('A', fake(session('A'))).s.forget();
    expect(localStorage.getItem('waymark-other-account')).toBeNull();
    expect([...stored.values()].join()).not.toContain('r-B');
  });

  it('a damaged entry is no account', () => {
    localStorage.setItem('waymark-other-account', '{"userId":"B"}');
    expect(readOther()).toBeNull();
    localStorage.setItem('waymark-other-account', 'not json');
    expect(readOther()).toBeNull();
    forgetOther();
  });

  it('keeps this account and clears the sign-in without ending it, for adding another', async () => {
    localStorage.setItem('sb-127-auth-token', '{"x":1}');
    localStorage.setItem('other-key', 'stays');
    const m = make('A', fake(session('A')));
    expect(await m.s.addAnother()).toBeNull();
    expect(localStorage.getItem('sb-127-auth-token')).toBeNull();
    expect(localStorage.getItem('other-key')).toBe('stays');
    expect(readOther()).toMatchObject({ userId: 'A', name: 'Noam' });
    expect(m.reload).toHaveBeenCalledWith('/login');
  });

  it.each(['network', 'throw'] as const)(
    'a %s failure keeps the other account and puts yours back',
    async (how) => {
      const c = fake(session('A'), new Set(['r-B']), how);
      keptB();
      const m = make('A', c);
      expect(await m.s.switchTo()).toBe(TRY_AGAIN);
      expect(readOther()).toMatchObject({ userId: 'B', refresh_token: 'r-B', from: 'A' });
      expect(c.now()?.user.id).toBe('A');
      expect(m.reload).not.toHaveBeenCalled();
      expect(m.wipe).not.toHaveBeenCalled(); // a failed switch keeps this account's cache
      expect(isSwitching()).toBe(false);
    },
  );

  it('a second tap while a switch runs does nothing', async () => {
    const c = fake(session('A'));
    keptB();
    const m = make('A', c);
    const first = m.s.switchTo();
    expect(await m.s.switchTo()).toBeNull();
    expect(await first).toBeNull();
    expect(c.setSession).toHaveBeenCalledOnce();
    expect(m.reload).toHaveBeenCalledOnce();
  });

  it('a third person signing in does not inherit the kept account', () => {
    keptB();
    make('C', fake(session('C')));
    expect(readOther()).toBeNull();
  });

  it('the kept account and the one it was kept beside keep it, also after signing out and in', () => {
    keptB();
    make('A', fake(session('A')));
    expect(readOther()?.userId).toBe('B');
    make('B', fake(session('B')));
    expect(readOther()?.userId).toBe('B');
  });

  it('an account kept to add another pairs with the first one that signs in', () => {
    localStorage.setItem(
      'waymark-other-account',
      JSON.stringify({ userId: 'A', name: 'N', access_token: 'a', refresh_token: 'r' }),
    );
    make('B', fake(session('B')));
    expect(readOther()?.from).toBe('B');
    make('C', fake(session('C')));
    expect(readOther()).toBeNull();
  });

  it('a redraw while a switch runs keeps the account being left (#1106)', async () => {
    const c = fake(session('A'));
    keptB();
    const m = make('A', c);
    const answer = c.setSession.getMockImplementation() as NonNullable<
      ReturnType<typeof c.setSession.getMockImplementation>
    >;
    c.setSession.mockImplementationOnce((t) => {
      m.s.other(); // Settings redraws
      make('A', c).s.other(); // also with the switcher made again
      return answer(t);
    });
    expect(await m.s.switchTo()).toBeNull();
    expect(readOther()).toMatchObject({ userId: 'A', refresh_token: 'r-A' });
  });

  // reload() only asks for the new page: the old one still runs until it arrives.
  it.each(['switchTo', 'addAnother'] as const)(
    'a redraw or second tap after %s, before the reload, keeps the account left (#1106)',
    async (how) => {
      const c = fake(session('A'));
      if (how === 'switchTo') keptB(); // adding another is refused while one is kept
      const m = make('A', c);
      expect(await m.s[how]()).toBeNull();
      m.s.other();
      make('A', c).s.other();
      await m.s.switchTo();
      expect(readOther()).toMatchObject({ userId: 'A', refresh_token: 'r-A' });
    },
  );

  // Another tab may have just kept this account and be about to leave it (#1111), so looking
  // never deletes: only signing out of it does.
  it('an entry for the signed-in account is not offered, and stays until it signs out', async () => {
    keptB();
    const m = make('B', fake(session('B')));
    expect(m.s.other()).toBeNull();
    expect(await m.s.switchTo()).toBe(needsSignIn(''));
    expect(readOther()?.userId).toBe('B');
    endKept('A');
    expect(readOther()?.userId).toBe('B');
    endKept('B');
    expect(readOther()).toBeNull();
    endKept('B'); // nothing kept: nothing to do
  });

  it('adding another does nothing while a switch runs, or after the page has left (#1111)', async () => {
    const c = fake(session('A'));
    keptB();
    const m = make('A', c);
    const told = vi.fn();
    const stop = m.s.watch(told);
    const first = m.s.switchTo();
    expect(m.s.held()).toBe(true);
    expect(await m.s.addAnother()).toBeNull();
    expect(await first).toBeNull();
    expect(m.s.held()).toBe(true); // the old page runs until the reload
    expect(await m.s.addAnother()).toBeNull();
    expect(m.reload).toHaveBeenCalledOnce();
    expect(readOther()).toMatchObject({ userId: 'A', refresh_token: 'r-A' });
    expect(told).toHaveBeenCalled();
    stop();
  });

  // A second tab's Settings, drawn before the first kept X and signed Y in, still offers to add.
  it('adding another doesn’t write over a different kept account (#1111)', async () => {
    keptB();
    localStorage.setItem('sb-127-auth-token', '{}');
    const m = make('A', fake(session('A')));
    expect(await m.s.addAnother()).toBe('Another account is already kept on this device.');
    expect(readOther()?.userId).toBe('B');
    expect(localStorage.getItem('sb-127-auth-token')).toBe('{}');
    expect(m.reload).not.toHaveBeenCalled();
  });

  // The page is A's; another tab has since signed C in, and this one hasn't heard.
  it.each(['switchTo', 'addAnother'] as const)(
    '%s on a page behind another tab changes nothing and starts afresh (#1142)',
    async (how) => {
      const c = fake(session('C'));
      if (how === 'switchTo') keptB();
      localStorage.setItem('sb-127-auth-token', '{}');
      const m = make('A', c);
      expect(await m.s[how]()).toBeNull();
      expect(m.reload).toHaveBeenCalledWith('/');
      expect(c.setSession).not.toHaveBeenCalled();
      expect(localStorage.getItem('sb-127-auth-token')).toBe('{}');
      expect(readOther()?.userId).toBe(how === 'switchTo' ? 'B' : undefined);
    },
  );

  it('doesn’t put back an account signed out in another tab during a failed switch (#1111)', async () => {
    const c = fake(session('A'), new Set(['r-B']), 'network');
    keptB();
    const m = make('A', c);
    const answer = c.setSession.getMockImplementation() as NonNullable<
      ReturnType<typeof c.setSession.getMockImplementation>
    >;
    c.setSession.mockImplementationOnce((t) => {
      // The other tab's sign-out, as App.tsx does it: the entry ends at once, then the session.
      endKept('A');
      c.become(null);
      return answer(t);
    });
    expect(await m.s.switchTo()).toBeNull();
    expect(c.setSession).toHaveBeenCalledOnce();
    expect(c.now()).toBeNull();
    expect(readOther()?.userId).toBe('B');
    expect(m.reload).toHaveBeenCalledWith('/'); // the page starts afresh, signed out
  });

  // While this tab's switch waits, another tab can rewrite the one slot (#1111). `meanwhile` is
  // that tab, acting just before the failure comes back.
  const failing = (how: 'network' | null, meanwhile: (c: ReturnType<typeof fake>) => void) => {
    const c = fake(session('A'), new Set(['r-B']), how);
    keptB();
    const m = make('A', c);
    const answer = c.setSession.getMockImplementation() as NonNullable<
      ReturnType<typeof c.setSession.getMockImplementation>
    >;
    c.setSession.mockImplementationOnce(async (t) => {
      const r = await answer(t);
      meanwhile(c);
      return r;
    });
    return { c, m };
  };
  /** The other account signs in afresh and is kept again, while nobody is left in. */
  const keptAnew = (c: ReturnType<typeof fake>) => {
    localStorage.setItem(
      'waymark-other-account',
      JSON.stringify({ userId: 'B', name: 'Keeper', access_token: 'a-B2', refresh_token: 'r-B2' }),
    );
    c.become(null);
  };
  /** The other tab's "Sign in to another account": it keeps A anew, with nobody beside it yet. */
  const setAside = () =>
    localStorage.setItem(
      'waymark-other-account',
      JSON.stringify({ userId: 'A', name: 'Noam', access_token: 'a-A', refresh_token: 'r-A' }),
    );

  describe.each([
    ['the network failing', 'network'],
    ['the token refused', null],
  ] as const)('a failed switch, with %s', (_, how) => {
    it('leaves alone a newer sign-in of the other account, kept meanwhile (#1179)', async () => {
      const { m } = failing(how, (c) => {
        endKept('A');
        keptAnew(c);
      });
      await m.s.switchTo();
      expect(readOther()).toMatchObject({ userId: 'B', refresh_token: 'r-B2' });
    });

    it('leaves alone an account another tab set aside, and doesn’t sign it back in', async () => {
      const { c, m } = failing(how, setAside);
      expect(await m.s.switchTo()).toBeNull();
      expect(readOther()).toMatchObject({ userId: 'A', refresh_token: 'r-A', from: '' });
      expect(c.setSession).toHaveBeenCalledOnce();
      expect(c.now()).toBeNull();
      expect(m.reload).toHaveBeenCalledWith('/'); // the page starts afresh, signed out
    });

    it('leaves it alone when someone else has since signed in there', async () => {
      const { c, m } = failing(how, (c) => {
        setAside();
        make('K', fake(session('K'))); // pairs the entry with K, as the other tab does
        c.become(session('K'));
      });
      expect(await m.s.switchTo()).toBeNull();
      expect(readOther()).toMatchObject({ userId: 'A', refresh_token: 'r-A', from: 'K' });
      expect(c.now()?.user.id).toBe('K');
      expect(m.reload).toHaveBeenCalledWith('/'); // this page was A's: it starts afresh (#1142)
    });

    it('writes nothing over a sign-out followed by another sign-in', async () => {
      const { m } = failing(how, (c) => {
        endKept('A');
        c.become(session('K'));
      });
      await m.s.switchTo();
      expect(readOther()).toBeNull();
    });
  });

  it('keeps the account left when it can’t be put back (#1111)', async () => {
    const c = fake(session('A'), new Set(['r-B', 'r-A']), 'network');
    keptB();
    const m = make('A', c);
    expect(await m.s.switchTo()).toBeNull();
    expect(c.setSession).toHaveBeenCalledTimes(2);
    expect(readOther()).toMatchObject({ userId: 'A', refresh_token: 'r-A' });
    expect(m.reload).toHaveBeenCalledWith('/');
  });

  // An expired token that can't be refreshed offline: no session is read, but nobody signed out.
  it('keeps the other account when this one is still stored but can’t be read (#1111)', async () => {
    const c = fake(session('A'), new Set(['r-B']), 'network');
    localStorage.setItem('sb-127-auth-token', JSON.stringify(session('A')));
    keptB();
    const m = make('A', c);
    expect(await m.s.switchTo()).toBe(TRY_AGAIN);
    expect(readOther()).toMatchObject({ userId: 'B', refresh_token: 'r-B', from: 'A' });
    expect(c.setSession).toHaveBeenCalledOnce();
    expect(m.reload).not.toHaveBeenCalled();
  });

  // The service no longer knows the kept session: auth-js then drops the one in use as well, and
  // another tab, hearing that as a sign-out, ends the copy just kept.
  it.each([
    ['', () => {}],
    [', also when another tab heard a sign-out', () => endKept('A')],
  ])('drops a kept session the service no longer knows%s (#1111)', async (_, otherTab) => {
    const c = fake(session('A'));
    keptB();
    const m = make('A', c);
    c.setSession.mockImplementationOnce(async () => {
      c.become(null);
      otherTab();
      return { data: { session: null, user: null }, error: new AuthSessionMissingError() };
    });
    expect(await m.s.switchTo()).toBe(needsSignIn('Keeper'));
    expect(c.now()?.user.id).toBe('A');
    expect(readOther()).toBeNull();
    expect(m.reload).not.toHaveBeenCalled();
  });

  it('a page is behind once it left, or another account or none is signed in (#1111)', async () => {
    const c = fake(session('A'));
    const signedIn = (id: string) =>
      localStorage.setItem('sb-127-auth-token', JSON.stringify(session(id)));
    expect(isBehind(c.client, '')).toBe(false); // the sign-in page, and nobody is in
    expect(isBehind(c.client, 'A')).toBe(true); // signed out
    signedIn('A');
    expect(isBehind(c.client, 'A')).toBe(false);
    signedIn('B');
    expect(isBehind(c.client, 'A')).toBe(true);
    localStorage.setItem('sb-127-auth-token', 'not json');
    expect(isBehind(c.client, 'A')).toBe(true);
    await make('A', c).s.addAnother();
    signedIn('A'); // signed back in elsewhere: this page's buttons are still spent
    expect(isBehind(c.client, 'A')).toBe(true);
  });

  it('doesn’t wait for ever for a switch that is never answered', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { locks: { request: () => new Promise(() => {}) } });
    const done = vi.fn();
    void switched().then(done);
    await vi.advanceTimersByTimeAsync(4000);
    expect(done).not.toHaveBeenCalled(); // a switch that is only slow is waited for
    await vi.advanceTimersByTimeAsync(2000);
    expect(done).toHaveBeenCalled();
    vi.useRealTimers();
  });

  // Chrome with site data blocked refuses the lock: Sign out must not wait on it (#1175).
  it.each([
    ['refuses', () => Promise.reject(new DOMException('no', 'SecurityError'))],
    [
      'throws on',
      () => {
        throw new DOMException('no', 'SecurityError');
      },
    ],
  ])('is over at once when the browser %s the lock', async (_, request) => {
    vi.stubGlobal('navigator', { locks: { request } });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(Promise.resolve().then(switched)).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('gives up waiting for another tab’s switch, and never runs it later (#1175)', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    vi.stubGlobal('navigator', {
      locks: {
        request: (_: string, options: { signal?: AbortSignal }) =>
          new Promise((_, refuse) => {
            signal = options.signal;
            signal?.addEventListener('abort', () => refuse(new DOMException('', 'AbortError')));
          }),
      },
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    localStorage.setItem('sb-127-auth-token', JSON.stringify(session('A')));
    keptB();
    const c = fake(session('A'));
    const m = make('A', c);
    const done = vi.fn();
    void m.s.switchTo().then(done);
    await vi.advanceTimersByTimeAsync(4000);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(done).toHaveBeenCalledWith(TRY_AGAIN);
    expect(signal?.aborted).toBe(true); // the browser then drops the request
    expect(m.s.held()).toBe(false);
    expect(c.setSession).not.toHaveBeenCalled();
    expect(readOther()).toMatchObject({ userId: 'B', refresh_token: 'r-B' });
    log.mockRestore();
    vi.useRealTimers();
  });

  const DEVICE = 'sb-127-auth-token';
  const onThisDevice = (s: Session) => localStorage.setItem(DEVICE, JSON.stringify(s));
  /**
   * A switch from A to B whose setSession stores as supabase-js does, through `deviceStorage`,
   * after `meanwhile` has happened on the device.
   */
  const storing = (meanwhile: () => void) => {
    onThisDevice(session('A'));
    keptB();
    const c = fake(session('A'));
    const answer = c.setSession.getMockImplementation() as NonNullable<
      ReturnType<typeof c.setSession.getMockImplementation>
    >;
    c.setSession.mockImplementationOnce(async (t) => {
      meanwhile();
      deviceStorage()?.setItem(DEVICE, JSON.stringify(session('B')));
      return answer(t);
    });
    const signOut = vi.fn(async () => ({ error: null }));
    Object.assign((c.client as { auth: object }).auth, { admin: { signOut } });
    return { m: make('A', c), signOut };
  };

  it('keeps the tokens this account was given while the switch waited', async () => {
    const { m } = storing(() => onThisDevice({ ...session('A'), refresh_token: 'r-A-new' }));
    expect(await m.s.switchTo()).toBeNull();
    expect(readOther()).toMatchObject({ userId: 'A', refresh_token: 'r-A-new' });
  });

  // Without the browser's locks two tabs can switch at once: the other one's is the same sign-in.
  it('doesn’t end the sign-in of the account that is now in on the device (#1179)', async () => {
    const { m, signOut } = storing(() => onThisDevice(session('B')));
    expect(await m.s.switchTo()).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
    expect(m.reload).toHaveBeenCalledWith('/');
  });

  it('doesn’t sign in an account forgotten while the switch waited for its answer', async () => {
    const { m, signOut } = storing(() => forgetOther());
    await m.s.switchTo();
    expect(signOut).toHaveBeenCalled();
    expect(readOther()).toBeNull();
    expect(JSON.parse(localStorage.getItem(DEVICE) ?? 'null')).toEqual(session('A'));
  });

  it('doesn’t put my sign-in back over somebody who signed in during a refused switch', async () => {
    onThisDevice(session('A'));
    keptB();
    const c = fake(session('A'), new Set(['r-B']));
    const answer = c.setSession.getMockImplementation() as NonNullable<
      ReturnType<typeof c.setSession.getMockImplementation>
    >;
    c.setSession.mockImplementationOnce((t) => {
      localStorage.removeItem(DEVICE); // as auth-js does with a refused refresh
      return answer(t);
    });
    c.setSession.mockImplementationOnce(async (t) => {
      onThisDevice(session('C'));
      deviceStorage()?.setItem(DEVICE, JSON.stringify(session('A')));
      return answer(t);
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await make('A', c).s.switchTo();
    expect(c.setSession).toHaveBeenCalledTimes(2);
    expect(JSON.parse(localStorage.getItem(DEVICE) ?? 'null')).toEqual(session('C'));
    log.mockRestore();
  });

  /** A password save whose answer doesn't come until `answer()`, stored as auth-js does it. */
  const slowSave = (c: ReturnType<typeof fake>) => {
    let answer = () => {};
    const slow = new Promise<void>((done) => (answer = done));
    Object.assign((c.client as { auth: object }).auth, {
      updateUser: async () => {
        await slow;
        deviceStorage()?.setItem(DEVICE, JSON.stringify(session('A')));
        return { error: null };
      },
    });
    return { done: savePassword(c.client, 'new password'), answer };
  };

  it.each([
    ['another account is in', () => onThisDevice(session('B')), session('B')],
    ['nobody is in', () => localStorage.removeItem(DEVICE), null],
  ])('a password saved after %s stores nothing (#1191)', async (_, meanwhile, then) => {
    onThisDevice(session('A'));
    const save = slowSave(fake(session('A')));
    meanwhile();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    save.answer();
    await expect(save.done).resolves.toEqual({ error: null }); // the password was saved
    expect(JSON.parse(localStorage.getItem(DEVICE) ?? 'null')).toEqual(then);
    log.mockRestore();
  });

  it('still saves a password when site data is blocked (#1191)', async () => {
    vi.stubGlobal('localStorage', {
      get length(): number {
        throw new DOMException('no', 'SecurityError');
      },
    });
    const updateUser = vi.fn(async () => ({ error: null }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(savePassword({ auth: { updateUser } } as never, 'new password')).resolves.toEqual({
      error: null,
    });
    expect(updateUser).toHaveBeenCalled();
    log.mockRestore();
  });

  it('a password save on its way doesn’t stop a refused switch putting this account back', async () => {
    onThisDevice(session('A'));
    keptB();
    const c = fake(session('A'));
    const save = slowSave(c);
    c.setSession
      .mockImplementationOnce(async () => {
        deviceStorage()?.removeItem(DEVICE);
        c.become(null);
        return { data: { session: null, user: null }, error: new AuthSessionMissingError() };
      })
      .mockImplementationOnce(async () => {
        deviceStorage()?.setItem(DEVICE, JSON.stringify(session('A')));
        c.become(session('A'));
        return { data: { session: session('A'), user: session('A').user }, error: null };
      });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await make('A', c).s.switchTo()).toBe(needsSignIn('Keeper'));
    expect(localStorage.getItem(DEVICE)).toContain('r-A');
    save.answer();
    await save.done;
    log.mockRestore();
  });

  it('leaves supabase-js its own fallback when storage is blocked', () => {
    vi.stubGlobal('localStorage', {
      setItem: () => {
        throw new DOMException('no', 'SecurityError');
      },
    });
    expect(deviceStorage()).toBeUndefined();
  });

  // Signed out while the switch waited its turn, or the stored session expired and was refused.
  it('goes to sign in when nobody is signed in anymore', async () => {
    const c = fake(null);
    keptB();
    const m = make('A', c);
    expect(await m.s.switchTo()).toBeNull();
    expect(m.reload).toHaveBeenCalledWith('/login');
    expect(c.setSession).not.toHaveBeenCalled();
    expect(readOther()?.userId).toBe('B');
  });

  it('says to try again when the session is stored but can’t be read', async () => {
    localStorage.setItem('sb-127-auth-token', JSON.stringify(session('A')));
    keptB();
    const m = make('A', fake(null));
    expect(await m.s.switchTo()).toBe(TRY_AGAIN);
    expect(m.reload).not.toHaveBeenCalled();
  });

  it('doesn’t sign in an account forgotten while the switch waited its turn', async () => {
    let turn = () => {};
    const waits = new Promise<void>((done) => (turn = done));
    vi.stubGlobal('navigator', {
      locks: { request: (_: string, __: object, run: () => unknown) => waits.then(run) },
    });
    const c = fake(session('A'));
    keptB();
    const m = make('A', c);
    const asked = m.s.switchTo();
    forgetOther(); // another tab
    turn();
    expect(await asked).toBe(needsSignIn('Keeper'));
    expect(c.setSession).not.toHaveBeenCalled();
    expect(readOther()).toBeNull();
  });

  it('is free again after a switch that failed', async () => {
    keptB();
    const m = make('A', fake(session('A'), new Set(['r-B']), 'network'));
    await m.s.switchTo();
    expect(m.s.held()).toBe(false);
  });

  it('keeps what a failed switch said, until another sign-in is kept (#1146)', async () => {
    keptB();
    const m = make('A', fake(session('A'), new Set(['r-B']), 'network'));
    await m.s.switchTo();
    expect(m.s.said()).toBe(TRY_AGAIN);
    localStorage.setItem(
      'waymark-other-account',
      JSON.stringify({ userId: 'B', access_token: 'a2', refresh_token: 'r2' }),
    );
    expect(m.s.said()).toBe('');
  });

  it('goes to sign in, with no words, when another tab already saved this account (#1146)', async () => {
    const c = fake(null);
    localStorage.setItem(
      'waymark-other-account',
      JSON.stringify({ userId: 'A', access_token: 'a-A', refresh_token: 'r-A' }),
    );
    const m = make('A', c);
    expect(await m.s.addAnother()).toBeNull();
    expect(m.reload).toHaveBeenCalledWith('/login');
    expect(readOther()).toMatchObject({ userId: 'A' });
  });

  // The session in use ran out and was refused while the switch waited, which then failed offline.
  it('doesn’t replace the kept account with a session that is dead (#1146)', async () => {
    const c = fake(session('A'));
    keptB();
    const m = make('A', c);
    c.setSession
      .mockImplementationOnce(async () => {
        c.become(null);
        return { data: { session: null, user: null }, error: new AuthRetryableFetchError('', 0) };
      })
      .mockImplementationOnce(async () => ({
        data: { session: null, user: null },
        error: new AuthApiError('refused', 400, 'refresh_token_not_found'),
      }));
    expect(await m.s.switchTo()).toBeNull();
    expect(readOther()).toMatchObject({ userId: 'B', refresh_token: 'r-B' });
    expect(m.reload).toHaveBeenCalledWith('/login');
  });

  it('nor with one the service no longer knows (#1146)', async () => {
    const c = fake(session('A'));
    keptB();
    const m = make('A', c);
    c.setSession
      .mockImplementationOnce(async () => {
        c.become(null);
        return { data: { session: null, user: null }, error: new AuthRetryableFetchError('', 0) };
      })
      .mockImplementationOnce(async () => ({
        data: { session: null, user: null },
        error: new AuthSessionMissingError(),
      }));
    expect(await m.s.switchTo()).toBeNull();
    expect(readOther()).toMatchObject({ userId: 'B', refresh_token: 'r-B' });
    expect(m.reload).toHaveBeenCalledWith('/login');
  });
});

describe('signing out of this device (#1448)', () => {
  const DEVICE = 'sb-x-auth-token';
  const ENDED = 'waymark-signed-out';
  const part = (o: object) => btoa(JSON.stringify(o));
  /** A login as the service issues it: a renewal keeps `session_id`, a new sign-in doesn't. */
  const login = (id: string, sessionId: string, n = 1): Session =>
    ({
      access_token: `${part({})}.${part({ sub: id, session_id: sessionId, n })}.s`,
      refresh_token: `r-${id}-${n}`,
      user: { id },
    }) as Session;
  const put = (s: Session) => localStorage.setItem(DEVICE, JSON.stringify(s));

  const client = (told = async () => ({ error: null as Error | null })) => {
    const calls: string[] = [];
    const signOut = vi.fn(async () => void calls.push('signOut'));
    const revoke = vi.fn<(token: string, scope: string) => ReturnType<typeof told>>(
      () => (calls.push('told'), told()),
    );
    return {
      calls,
      signOut,
      revoke,
      c: { auth: { signOut, admin: { signOut: revoke } } } as never,
    };
  };

  it('removes the login before anything is waited for, then tells the service once', async () => {
    put(login('A', 's1'));
    const k = client(() => new Promise(() => {})); // never answered
    const done = signOutHere(k.c, 'A');
    expect(localStorage.getItem(DEVICE)).toBeNull(); // nothing awaited yet
    await done;
    await signOutHere(k.c, 'A'); // a second tap
    expect(k.revoke.mock.calls).toEqual([[login('A', 's1').access_token, 'local']]);
    expect(k.calls).toEqual(['told', 'signOut', 'signOut']);
  });

  it('leaves a login that is another account’s', async () => {
    put(login('B', 's2'));
    const k = client();
    await signOutHere(k.c, 'A');
    expect(JSON.parse(localStorage.getItem(DEVICE) ?? 'null')).toEqual(login('B', 's2'));
    expect(k.calls).toEqual([]);
  });

  it('keeps the rounds that wait only for a sign-in that ran out (#1698)', async () => {
    const key = 'waymark-unsaved:A';
    put(login('A', 's1'));
    localStorage.setItem(key, '[1]');
    await signOutHere(client().c, 'A', true);
    expect(localStorage.getItem(key)).toBe('[1]');
    expect(localStorage.getItem(DEVICE)).toBeNull();
    put(login('A', 's3'));
    await signOutHere(client().c, 'A');
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('ends the kept copy of the account signed out, and keeps the other', async () => {
    put(login('A', 's1'));
    keptB();
    await signOutHere(client().c, 'A');
    expect(readOther()?.userId).toBe('B');
    put(login('B', 's2'));
    await signOutHere(client().c, 'B');
    expect(readOther()).toBeNull();
  });

  it('never stores or reads a renewal of the login signed out', async () => {
    put(login('A', 's1'));
    const storage = deviceStorage();
    await signOutHere(client().c, 'A');
    const late = JSON.stringify(login('A', 's1', 2));
    expect(() => storage?.setItem(DEVICE, late)).toThrow('changed');
    expect(localStorage.getItem(DEVICE)).toBeNull();
    // A tab that hadn't heard of the sign-out yet wrote it all the same.
    localStorage.setItem(DEVICE, late);
    expect(storage?.getItem(DEVICE)).toBeNull();
    expect(localStorage.getItem(DEVICE)).toBeNull();
    // A new sign-in of the same account is stored and read as ever.
    const fresh = JSON.stringify(login('A', 's3'));
    storage?.setItem(DEVICE, fresh);
    expect(storage?.getItem(DEVICE)).toBe(fresh);
  });

  it.each([
    ['refuses', async () => ({ error: new Error('no') })],
    ['can’t be reached', async () => Promise.reject(new Error('offline'))],
  ])('logs when the service %s, and signs out all the same', async (_, told) => {
    put(login('A', 's1'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const k = client(told);
    await expect(signOutHere(k.c, 'A')).resolves.toBeUndefined();
    await vi.waitFor(() => expect(log).toHaveBeenCalledOnce());
    expect(k.signOut).toHaveBeenCalledWith({ scope: 'local' });
    log.mockRestore();
  });

  it('removes the login when there is no room to note the sign-out', async () => {
    put(login('A', 's1'));
    const set = localStorage.setItem;
    localStorage.setItem = (k: string, v: string) => {
      if (k === ENDED) throw new Error('full');
      set(k, v);
    };
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await signOutHere(client().c, 'A');
    expect(localStorage.getItem(DEVICE)).toBeNull();
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it('still signs out when site data is blocked', async () => {
    vi.stubGlobal('localStorage', {
      get length(): number {
        throw new Error('blocked');
      },
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const k = client();
    await signOutHere(k.c, 'A');
    expect(k.calls).toEqual(['signOut']);
    log.mockRestore();
  });
});
