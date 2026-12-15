import type { Session } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetOther, isSwitching, NEEDS_SIGN_IN, readOther, switcher } from './accounts.ts';

const session = (id: string): Session =>
  ({ access_token: `a-${id}`, refresh_token: `r-${id}`, user: { id } }) as Session;

/** A client holding one session, like supabase-js: setSession replaces it, or fails and may end it. */
function fake(start: Session | null, refuses = new Set<string>()) {
  let now = start;
  const setSession = vi.fn(async (t: { access_token: string; refresh_token: string }) => {
    if (refuses.has(t.refresh_token)) {
      now = null; // a refused refresh ends the session in use too
      return { data: { session: null, user: null }, error: new Error('refused') };
    }
    now = session(t.refresh_token.slice(2));
    return { data: { session: now, user: now.user }, error: null };
  });
  const client = { auth: { getSession: async () => ({ data: { session: now } }), setSession } };
  return { client: client as never, setSession, now: () => now };
}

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
afterEach(() => vi.unstubAllGlobals());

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
    expect(await m.s.switchTo()).toBe(NEEDS_SIGN_IN); // a repeat tap on a stale one does nothing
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
    expect(await m.s.switchTo()).toBe('That account needs you to sign in again.');
    expect(readOther()).toBeNull();
    expect(c.now()?.user.id).toBe('A');
    expect(m.reload).not.toHaveBeenCalled();
    expect(isSwitching()).toBe(false);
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
});
