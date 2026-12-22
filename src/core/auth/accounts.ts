import { isAuthApiError, type Session, type SupabaseClient } from '@supabase/supabase-js';

// One other account kept on this device (#925, ADR 0067): the learning account and the keeper's
// account switch in a tap. It is kept in localStorage, where supabase-js keeps the current
// session, and nowhere else: the tokens go from this device to the same sign-in service only.

const KEY = 'waymark-other-account';
export const NEEDS_SIGN_IN = 'That account needs you to sign in again.';
export const TRY_AGAIN = 'Couldn’t switch right now. Try again.';

export interface OtherAccount {
  userId: string;
  name: string;
  access_token: string;
  refresh_token: string;
  /** The account that was signed in (or switched to) when this was kept; '' until one signs in. */
  from: string;
}

const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';

export function readOther(): OtherAccount | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    return isText(o.userId) && isText(o.access_token) && isText(o.refresh_token)
      ? {
          userId: o.userId,
          name: typeof o.name === 'string' ? o.name : '',
          access_token: o.access_token,
          refresh_token: o.refresh_token,
          from: typeof o.from === 'string' ? o.from : '',
        }
      : null;
  } catch {
    return null; // storage blocked or the entry is damaged: no other account
  }
}

/** "Forget this account": the tokens are removed from the device. */
export function forgetOther(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage blocked: nothing was kept
  }
}

function store(o: OtherAccount): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(o));
    return true;
  } catch {
    return false;
  }
}

const keep = (session: Session, name: string, from = '') =>
  store({
    userId: session.user.id,
    name,
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    from,
  });

/**
 * Sign out keeps the other account for the next switch, so a third person signing in on this
 * device must not inherit it: only the kept account and the one it was kept beside may be here.
 */
function claim(userId: string): void {
  const o = readOther();
  if (!o || o.userId === userId) return;
  if (!o.from)
    store({ ...o, from: userId }); // kept to add another: the first one in is its pair
  else if (o.from !== userId) forgetOther();
}

/** Set while a switch runs, so the app doesn't treat the brief gap between accounts as signing out. */
let busy = false;
export const isSwitching = () => busy;

export type AccountClient = Pick<SupabaseClient, 'auth'>;

/** Clients whose page is reloading to leave an account: until it does, it still shows that one. */
const left = new WeakSet<AccountClient>();

export interface Switcher {
  /** The kept account when it isn't the one signed in now. */
  other(): { name: string } | null;
  /** Resolves to what to tell the player when it failed; null after a switch (the page reloads). */
  switchTo(): Promise<string | null>;
  /** Keeps this account, ends the page's use of it without signing it out, and opens sign-in. */
  addAnother(): Promise<string | null>;
  forget(): void;
}

/**
 * `name` is the signed-in player's name, kept with their session when they step aside. `wipe`
 * clears what the device keeps for one account (the downloaded deck) and `reload` starts the
 * page afresh, so nothing of one account reaches the other.
 */
export function switcher(
  client: AccountClient,
  userId: string,
  name: () => string,
  wipe: () => Promise<unknown>,
  reload: (to: string) => void,
): Switcher {
  claim(userId);
  const current = async () => (await client.auth.getSession()).data.session;
  const finish = async (to: string) => {
    await wipe().catch(() => {});
    reload(to);
    return null;
  };
  // An entry for this very account is stale, unless we are leaving it: then it is the one to keep.
  const forgetStale = () => {
    if (!busy && !left.has(client)) forgetOther();
  };
  return {
    other() {
      const o = readOther();
      if (o?.userId === userId) forgetStale();
      return o && o.userId !== userId ? { name: o.name } : null;
    },
    async switchTo() {
      if (busy) return null; // a second tap while one runs: the first decides
      const o = readOther();
      if (!o || o.userId === userId) {
        if (o) forgetStale();
        return NEEDS_SIGN_IN;
      }
      busy = true;
      try {
        const mine = await current();
        if (!mine) return NEEDS_SIGN_IN;
        if (!keep(mine, name(), o.userId)) return 'Couldn’t switch on this device. Try again.';
        let error: unknown = null;
        try {
          const r = await client.auth.setSession(o);
          error = r.error ?? (r.data.session ? null : new Error('no session'));
        } catch (e) {
          error = e;
        }
        if (!error) {
          // Only after a switch that worked: a failed one keeps this account's cache. shortcut: the old
          // page runs until the reload and could still fill the pack cache or resend a held report.
          left.add(client);
          return await finish('/');
        }
        // Only the service saying no ends the kept account; a network error (another class) or a throw keeps it.
        const refused = isAuthApiError(error) && [400, 401, 403].includes(error.status);
        if (refused) forgetOther();
        else store(o);
        // A failed refresh can end the session in use too: put it back.
        if (!(await current())) await client.auth.setSession(mine).catch(() => {});
        return refused ? NEEDS_SIGN_IN : TRY_AGAIN;
      } catch {
        return TRY_AGAIN;
      } finally {
        busy = false;
      }
    },
    async addAnother() {
      const mine = await current();
      if (!mine || !keep(mine, name())) return 'Couldn’t save this account on this device.';
      try {
        // Not signOut: that would end this account's login for good. Its kept session stays valid.
        const keys = Array.from(
          { length: localStorage.length },
          (_, n) => localStorage.key(n) ?? '',
        );
        for (const k of keys) if (/^sb-.+-auth-token$/.test(k)) localStorage.removeItem(k);
      } catch {
        return 'Couldn’t switch on this device. Try again.';
      }
      left.add(client);
      return finish('/login');
    },
    forget: forgetOther,
  };
}
