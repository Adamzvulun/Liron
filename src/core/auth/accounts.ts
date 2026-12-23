import {
  isAuthApiError,
  isAuthSessionMissingError,
  type Session,
  type SupabaseClient,
} from '@supabase/supabase-js';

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
 * Ends the kept entry of an account that signed out, or that signed in afresh (the new session
 * replaces it). Looking at an entry never deletes it: another tab may have just kept it and be
 * about to leave (#1111). Auth events can't tell a fresh sign-in from a reload, so call it where
 * a password is typed, and once when an emailed link opens.
 */
export function endKept(userId: string): void {
  if (readOther()?.userId === userId) forgetOther();
}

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
const SWITCH = 'waymark-switch';
// A refused switch ends the session for a moment before it is put back, and the other tabs hear
// of it. A lock, which a closed tab lets go of, tells them when that is over.
const alone = <T>(run: () => Promise<T>): Promise<T> =>
  globalThis.navigator?.locks ? navigator.locks.request(SWITCH, run) : run();
/** Resolves once no tab is switching, or after a few seconds: a switch may never be answered. */
export const switched = () =>
  Promise.race([alone(async () => {}), new Promise<void>((done) => setTimeout(done, 5000))]);
const watchers = new Set<() => void>();
const changed = () => watchers.forEach((tell) => tell());

export type AccountClient = Pick<SupabaseClient, 'auth'>;

/** Clients whose page is reloading to leave an account: until it does, it still shows that one. */
const left = new WeakSet<AccountClient>();

/** Where supabase-js keeps the signed-in session. */
const sessionKeys = () =>
  Array.from({ length: localStorage.length }, (_, n) => localStorage.key(n) ?? '').filter((k) =>
    /^sb-.+-auth-token$/.test(k),
  );

/**
 * Whether a page that shows `shown` ('' for nobody) may no longer act: it has left its account, or
 * the device has another one signed in, or none. Read straight from storage, so it needs no network.
 */
export function isBehind(client: AccountClient, shown: string): boolean {
  if (left.has(client)) return true;
  try {
    const [key] = sessionKeys();
    const session = JSON.parse((key && localStorage.getItem(key)) || 'null') as Session | null;
    return (session?.user.id ?? '') !== shown;
  } catch {
    return true; // can't tell: start afresh
  }
}

export interface Switcher {
  /** The kept account when it isn't the one signed in now. */
  other(): { name: string } | null;
  /** Resolves to what to tell the player when it failed; null after a switch (the page reloads). */
  switchTo(): Promise<string | null>;
  /** Keeps this account, ends the page's use of it without signing it out, and opens sign-in. */
  addAnother(): Promise<string | null>;
  forget(): void;
  /** True while a switch runs, and once this page has left its account: no account action then. */
  held(): boolean;
  /** Calls `tell` when `held` may have changed; returns the way to stop. */
  watch(tell: () => void): () => void;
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
  const held = () => busy || left.has(client);
  // The account being switched to: its entry is written over while the switch runs.
  let going: OtherAccount | null = null;
  return {
    held,
    watch(tell) {
      watchers.add(tell);
      globalThis.window?.addEventListener('storage', tell); // another tab changed what is kept
      return () => {
        watchers.delete(tell);
        globalThis.window?.removeEventListener('storage', tell);
      };
    },
    other() {
      const o = going ?? readOther();
      return o && o.userId !== userId ? { name: o.name } : null;
    },
    async switchTo() {
      if (busy) return null; // a second tap while one runs: the first decides
      const shown = readOther();
      if (!shown || shown.userId === userId) return NEEDS_SIGN_IN;
      busy = true;
      going = shown;
      changed();
      try {
        return await alone(async () => {
          const mine = await current();
          // Signed out meanwhile (a sign-out isn't heard while this waits), or an expired session
          // the service refused: nobody is in. Still stored means it only couldn't be read.
          if (!mine) return isBehind(client, userId) ? await finish('/login') : TRY_AGAIN;
          // Another tab signed someone else in, unheard here: this page can't act for them (#1142).
          if (mine.user.id !== userId) return await finish('/');
          // Read again: another tab may have changed the slot while this one waited its turn.
          const o = readOther();
          if (!o || o.userId === userId) return NEEDS_SIGN_IN;
          going = o;
          if (!keep(mine, name(), o.userId)) return 'Couldn’t switch on this device. Try again.';
          let error: unknown;
          try {
            const r = await client.auth.setSession(o);
            error = r.error ?? (r.data.session ? null : new Error('no session'));
          } catch (e) {
            error = e;
          }
          if (!error) {
            // Only after a switch that worked: a failed one keeps this account's cache. shortcut: the old
            // page runs until the reload and could still fill the pack cache (it sends nothing, #1142).
            left.add(client);
            return await finish('/');
          }
          // Only the service saying no ends the kept account; a network error (another class) or a throw keeps it.
          // "Session missing" is its no to a kept session it no longer knows, and auth-js then drops
          // the session in use too, which another tab may take for a sign-out.
          const unknown = isAuthSessionMissingError(error);
          const refused =
            unknown || (isAuthApiError(error) && [400, 401, 403].includes(error.status));
          // Another tab may have signed this account out (no entry), or set it aside to sign in to
          // another, which keeps it with no `from` (#1111).
          const kept = readOther();
          const ours = kept?.userId === mine.user.id && kept.from === o.userId;
          // Stored but unreadable (expired, and offline) is still in: only storage says it is gone.
          const signedIn = async () =>
            isBehind(client, mine.user.id) ? (await current())?.user.id : mine.user.id;
          // A failed refresh can end the session in use too: put it back, unless a tab ended it. The
          // service won't take back one that a tab really signed out.
          if (!(await signedIn()) && (ours || (unknown && !kept)))
            await client.auth.setSession(mine).catch(() => {});
          const now = await signedIn();
          // Write over the one slot only if it can't hold the only copy of an account: ours with this
          // account still in, or empty with nobody else in.
          if (now === mine.user.id ? ours || !kept : !now && !kept) {
            if (refused) forgetOther();
            else store(o);
          }
          // Nobody is in, or another tab signed someone else in: this page can't go on.
          if (now !== mine.user.id) return await finish('/');
          return refused ? NEEDS_SIGN_IN : TRY_AGAIN;
        });
      } catch {
        return TRY_AGAIN;
      } finally {
        busy = false;
        if (!left.has(client)) going = null;
        changed();
      }
    },
    async addAnother() {
      // It would keep this account over the one being switched to, or just left (#1111).
      if (held()) return null;
      const mine = await current();
      if (mine && mine.user.id !== userId) return finish('/');
      const o = readOther();
      // This page may be behind another tab: never write over a different account (#1111).
      if (mine && o && o.userId !== mine.user.id)
        return 'Another account is already kept on this device.';
      if (!mine || !keep(mine, name())) return 'Couldn’t save this account on this device.';
      try {
        // Not signOut: that would end this account's login for good. Its kept session stays valid.
        for (const k of sessionKeys()) localStorage.removeItem(k);
      } catch {
        return 'Couldn’t switch on this device. Try again.';
      }
      left.add(client);
      changed();
      return finish('/login');
    },
    forget() {
      forgetOther();
      changed();
    },
  };
}
