import { isAuthApiError, isAuthSessionMissingError, type Session } from '@supabase/auth-js';
import type { Db } from './db.ts';
import { forgetKept } from '../progress/unsavedStore.ts';
import { forgetPasswordWish, passwordSet } from './passwordWish.ts';

// One other account kept on this device (#925, ADR 0067): the learning account and the keeper's
// account switch in a tap. It is kept in localStorage, where auth-js keeps the current
// session, and nowhere else: the tokens go from this device to the same sign-in service only.

const KEY = 'waymark-other-account';
export const needsSignIn = (name: string) =>
  `${name || 'The other account'} needs to sign in again. Choose Another account to sign in.`;
export const TRY_AGAIN = 'Couldn’t switch right now. Try again.';

export interface OtherAccount {
  userId: string;
  name: string;
  access_token: string;
  refresh_token: string;
  /** The account that was signed in (or switched to) when this was kept; '' until one signs in. */
  from: string;
  /** While a switch to this entry runs: the account being left, until a tab signs it out. */
  leaving?: string;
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
          ...(isText(o.leaving) && { leaving: o.leaving }),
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
  const o = readOther();
  if (o?.userId === userId) forgetOther();
  else if (o?.leaving === userId) store({ ...o, leaving: '' });
}

/** A typed password signed this account in, so it has one: nothing to ask it for (#1797). */
export function passwordTyped(userId: string): void {
  passwordSet(userId);
  endKept(userId);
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

/** The service saying no to a session, not a network that failed. */
const isRefusal = (e: unknown) =>
  isAuthSessionMissingError(e) || (isAuthApiError(e) && [400, 401, 403].includes(e.status));

/** Set while a switch runs, so the app doesn't treat the brief gap between accounts as signing out. */
let busy = false;
export const isSwitching = () => busy;
const SWITCH = 'waymark-switch';
/** How long anything waits for a switch: it may never be answered. */
const WAIT = 5000;
const pause = () => new Promise<void>((done) => setTimeout(done, WAIT));
// A refused switch ends the session for a moment before it is put back, and the other tabs hear
// of it. A lock, which a closed tab lets go of, tells them when that is over.
// Async, so a browser that throws on asking for the lock rejects like one that refuses it.
const alone = async <T>(run: () => Promise<T>, signal?: AbortSignal): Promise<T> => {
  const locks = globalThis.navigator?.locks;
  if (!locks) return run();
  return signal ? locks.request(SWITCH, { signal }, run) : locks.request(SWITCH, run);
};
/** Resolves once no tab is switching, after a few seconds, or at once without the lock (#1175). */
export const switched = () =>
  Promise.race([
    alone(async () => {}).catch((e: unknown) => console.error('Waymark: no switch lock', e)),
    pause(),
  ]);
const watchers = new Set<() => void>();
const changed = () => watchers.forEach((tell) => tell());

/**
 * Why the last switch didn't happen, kept here so Settings still says it when opened again (#1146).
 * `of` is what was kept then: after another sign-in is kept, it is no longer true.
 */
let failure: { text: string; of: string } | null = null;
const keptNow = () => readOther()?.refresh_token ?? '';
function say(text: string | null): string | null {
  if (text) {
    failure = { text, of: keptNow() };
    changed();
  }
  return text;
}

export type AccountClient = Pick<Db, 'auth'>;

/** Clients whose page is reloading to leave an account: until it does, it still shows that one. */
const left = new WeakSet<AccountClient>();

/** What a token says of `name`; '' for one that doesn't, or a key that is no token. */
export function claimOf(token: string, name: 'sub' | 'session_id'): string {
  try {
    const part = token.split('.')[1] ?? '';
    const value = (
      JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as Record<string, unknown>
    )[name];
    return typeof value === 'string' ? value : '';
  } catch {
    return '';
  }
}

/** Where auth-js keeps the signed-in session. */
const SESSION_KEY = /^sb-.+-auth-token$/;
const sessionKeys = () =>
  Array.from({ length: localStorage.length }, (_, n) => localStorage.key(n) ?? '').filter((k) =>
    SESSION_KEY.test(k),
  );

const onDevice = (): Session | null => {
  const [key] = sessionKeys();
  return JSON.parse((key && localStorage.getItem(key)) || 'null') as Session | null;
};

/** The account signed in on this device; '' for none, or one that can't be read. */
export function signedInId(): string {
  try {
    return onDevice()?.user.id ?? '';
  } catch {
    return '';
  }
}

/** The sign-in signed out here last: its renewals are never stored or read again (#1448). */
const ENDED = 'waymark-signed-out';
const isEnded = (session: string) => {
  try {
    const id = claimOf((JSON.parse(session) as Session).access_token, 'session_id');
    return id !== '' && id === localStorage.getItem(ENDED);
  } catch {
    return false; // damaged: auth-js deals with it
  }
};

/**
 * Signs `userId` out of this device. The stored login goes first, before any wait, so it never
 * depends on the network; the service is told after, and that may fail (#1448). Another account's
 * login is left alone (#1142). `keepWaiting`: the rounds kept on the device wait for the account
 * (#1698), as the player is signing in again after the sign-in ran out, or pressed “Sign out” on
 * “Set your password”, which gives no warning.
 */
export async function signOutHere(
  client: AccountClient,
  userId: string,
  keepWaiting = false,
): Promise<void> {
  forgetPasswordWish(userId);
  if (!keepWaiting) forgetKept(userId); // first, before any wait: another tab can't write it back once signed out
  let token = '';
  try {
    const session = onDevice();
    if (session && session.user.id !== userId) return;
    endKept(userId); // at once: another tab's switch may hold useAuth back
    if (session) {
      token = session.access_token;
      try {
        localStorage.setItem(ENDED, claimOf(token, 'session_id'));
      } catch (e) {
        console.error('Waymark: noting the sign-out failed', e); // the removal still follows
      }
      for (const k of sessionKeys()) localStorage.removeItem(k);
    }
  } catch (e) {
    console.error('Waymark: clearing the sign-in on this device failed', e); // signOut still follows
  }
  if (token) {
    const failed = (e: unknown) => console.error('Waymark: telling the service failed', e);
    // auth-js finds no session to revoke by now, so the token goes from here.
    void client.auth.admin
      .signOut(token, 'local')
      .then(({ error }) => error && failed(error), failed);
  }
  await client.auth.signOut({ scope: 'local' });
}

/**
 * Set while a switch calls setSession: whether the sign-in client may store `next` on the device,
 * or with null take the stored session away. An answer can come very late, when somebody else
 * is here (#1179): it must not reach the storage every tab reads.
 */
let guard: ((next: Session | null) => boolean) | null = null;

/** The accounts that calls in `asOwner` began with, one entry a call. */
const saves = new Set<{ of: string }>();
/** The account a failed switch is putting back, over nobody: its save doesn't stand in the way. */
let restoring = '';
const stale = (id: string) =>
  id !== restoring && [...saves].some((s) => s.of === id) && onDevice()?.user.id !== id;
class DeviceMoved extends Error {}

/**
 * Runs a sign-in call that ends by storing a session of the account now in. Answered after a Switch
 * or a Sign out, in any tab, it stores nothing and rejects (#1191).
 */
export async function asOwner<T>(run: () => Promise<T>): Promise<T> {
  let of = '';
  try {
    of = onDevice()?.user.id ?? '';
  } catch (e) {
    console.error('Waymark: the sign-in on this device can’t be read', e); // nothing to guard
  }
  const save = { of };
  saves.add(save);
  try {
    return await run();
  } finally {
    saves.delete(save);
  }
}

/** Saves a new password, which stands even when the late answer's session is refused. */
export async function savePassword(client: AccountClient, password: string, asked = false) {
  const id = signedInId(); // now: a late answer can find someone else here
  try {
    const result = await asOwner(() => client.auth.updateUser({ password }));
    if (!result.error) passwordSet(id, asked);
    return result;
  } catch (e) {
    if (!(e instanceof DeviceMoved)) throw e;
    console.error('Waymark: password saved for an account no longer signed in here', e);
    passwordSet(id, asked);
    return { error: null };
  }
}

/** The sign-in client's storage: localStorage, behind `guard` and `asOwner`. */
export function deviceStorage() {
  try {
    localStorage.setItem(`${KEY}-probe`, '');
    localStorage.removeItem(`${KEY}-probe`);
  } catch {
    return undefined; // storage blocked: auth-js then keeps the session in memory
  }
  return {
    getItem(k: string) {
      const v = localStorage.getItem(k);
      if (v === null || !SESSION_KEY.test(k) || !isEnded(v)) return v;
      localStorage.removeItem(k); // written by a tab that hadn't heard of the sign-out yet
      return null;
    },
    setItem(k: string, v: string) {
      if (SESSION_KEY.test(k)) {
        const next = JSON.parse(v) as Session;
        if (isEnded(v) || (guard && !guard(next)) || stale(next.user?.id ?? ''))
          throw new DeviceMoved('The sign-in on this device changed');
      }
      localStorage.setItem(k, v);
    },
    removeItem(k: string) {
      if (guard && SESSION_KEY.test(k) && !guard(null)) return;
      localStorage.removeItem(k);
    },
  };
}

/** The dropped sign-in being ended: the one request another account's token may still make. */
let dropping = '';
export const isDropped = (authorization: string | null) =>
  dropping !== '' && authorization === `Bearer ${dropping}`;

/** Ends at the service a sign-in that never reached the device: that session, no other. */
async function end(client: AccountClient, { access_token }: Session): Promise<void> {
  dropping = access_token;
  const failed = (e: unknown) => console.error('Waymark: ending a dropped sign-in failed', e);
  await Promise.race([
    client.auth.admin
      .signOut(access_token, 'local')
      .then(({ error }) => error && failed(error), failed),
    pause(),
  ]);
  dropping = '';
}

/**
 * Whether a page that shows `shown` ('' for nobody) may no longer act: it has left its account, or
 * the device has another one signed in, or none. Read straight from storage, so it needs no network.
 */
export function isBehind(client: AccountClient, shown: string): boolean {
  if (left.has(client)) return true;
  try {
    return (onDevice()?.user.id ?? '') !== shown;
  } catch {
    return true; // can't tell: start afresh
  }
}

export interface Switcher {
  /** The kept account when it isn't the one signed in now. */
  other(): { name: string } | null;
  /** What the last try left to say, '' for nothing. */
  said(): string;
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
  // The account being switched to, so its row stays while the switch runs.
  let going: OtherAccount | null = null;
  // Nothing else is kept to switch to: say who has to sign in, and where.
  const signInAgain = (name: string) => {
    const k = readOther();
    return k && k.userId !== userId ? TRY_AGAIN : needsSignIn(name);
  };
  const methods: Switcher = {
    held,
    said: () => (failure && failure.of === keptNow() ? failure.text : ''),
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
      if (!shown || shown.userId === userId) return needsSignIn(''); // nothing kept, or only this account
      failure = null;
      busy = true;
      going = shown;
      changed();
      // Only the wait for another tab's switch is timed: once granted, this one runs to its answer.
      const wait = new AbortController();
      const timer = setTimeout(() => wait.abort(), WAIT);
      try {
        return await alone(async () => {
          clearTimeout(timer);
          const session = await current();
          // Signed out meanwhile (a sign-out isn't heard while this waits), or an expired session
          // the service refused: nobody is in. Still stored means it only couldn't be read.
          if (!session) return isBehind(client, userId) ? await finish('/login') : TRY_AGAIN;
          // Another tab signed someone else in, unheard here: this page can't act for them (#1142).
          if (session.user.id !== userId) return await finish('/');
          // Read again: another tab may have changed the slot while this one waited its turn.
          const o = readOther();
          if (!o || o.userId === userId) return needsSignIn(shown.name);
          going = o;
          // Both accounts stay on the device until the service has answered (#1134).
          if (!store({ ...o, leaving: userId }))
            return 'Couldn’t switch on this device. Try again.';
          let mine = session;
          let dropped = null as Session | null;
          // The switch stands only if this account is still the one in, and the other still kept.
          guard = (next) => {
            const now = onDevice();
            if (!next) return !now || now.user.id === userId;
            if (next.user.id !== o.userId) return true;
            if (now?.user.id === userId && readOther()?.userId === o.userId) {
              mine = now; // with any tokens refreshed during the wait
              return true;
            }
            dropped = next;
            return false;
          };
          let error: unknown;
          try {
            const r = await client.auth.setSession(o);
            error = r.error ?? (r.data.session ? null : new Error('no session'));
          } catch (e) {
            error = e;
          } finally {
            guard = null;
          }
          if (dropped) {
            // Not while that account is the one in here: it may be this very sign-in, stored meanwhile.
            if (onDevice()?.user.id !== o.userId) await end(client, dropped);
            if (readOther()?.refresh_token === o.refresh_token) forgetOther();
            return isBehind(client, userId) ? await finish('/') : signInAgain(o.name);
          }
          if (!error) {
            keep(mine, name(), o.userId);
            // Only after a switch that worked: a failed one keeps this account's cache. shortcut: the old
            // page runs until the reload and could still fill the pack cache (it sends nothing, #1142).
            left.add(client);
            return await finish('/');
          }
          console.error('Waymark: switching accounts failed', error);
          // Only the service saying no ends the kept account; a network error (another class) or a throw keeps it.
          // "Session missing" is its no to a kept session it no longer knows, and auth-js then drops
          // the session in use too, which another tab may take for a sign-out.
          const unknown = isAuthSessionMissingError(error);
          const refused = isRefusal(error);
          // Another tab may have signed this account out (the mark is gone), or set it aside to sign
          // in to another, which keeps it with no `from` (#1111).
          const kept = readOther();
          const ours = kept?.userId === o.userId && kept.leaving === userId;
          const aside = kept?.userId === userId;
          // Stored but unreadable (expired, and offline) is still in: only storage says it is gone.
          const signedIn = async () =>
            isBehind(client, userId) ? (await current())?.user.id : userId;
          // A failed refresh can end the session in use too: put it back, unless a tab ended it. The
          // service won't take back one that a tab really signed out.
          // Refused too: this session ran out and is dead, so it mustn't replace the kept one.
          let dead = false;
          if (!(await signedIn()) && (ours || (unknown && !aside))) {
            guard = () => [undefined, userId].includes(onDevice()?.user.id);
            restoring = userId;
            await client.auth
              .setSession(mine)
              .then((r) => {
                dead = isRefusal(r.error);
              })
              .catch((e: unknown) => console.error('Waymark: putting the sign-in back failed', e))
              .finally(() => {
                guard = null;
                restoring = '';
              });
          }
          const now = await signedIn();
          const slot = readOther();
          // Only the entry this switch was for: a newer sign-in of that account may be kept by now.
          if (slot?.refresh_token === o.refresh_token) {
            if (refused) forgetOther();
            else store(o); // without the mark
          }
          // Someone else is in: what is kept isn't theirs unless it was kept beside them.
          if (now && now !== userId) claim(now);
          // Nobody is in though no tab signed this account out: the one slot keeps it instead.
          else if (!now && ours && !dead && (!slot || slot.leaving === userId))
            keep(mine, name(), o.userId);
          // Nobody is in, or another tab signed someone else in: this page can't go on.
          if (now !== userId) return await finish(dead && !now ? '/login' : '/');
          return refused ? signInAgain(o.name) : TRY_AGAIN;
        }, wait.signal);
      } catch (e) {
        console.error('Waymark: switching accounts failed', e);
        // Gave up on the wait. Whatever this tab let pass as part of a switch is looked at now.
        if (wait.signal.aborted && isBehind(client, userId)) return finish('/');
        return TRY_AGAIN;
      } finally {
        clearTimeout(timer);
        busy = false;
        if (!left.has(client)) going = null;
        changed();
      }
    },
    async addAnother() {
      // It would keep this account over the one being switched to, or just left (#1111).
      if (held()) return null;
      // Cleared first, so the same failure said again is heard again.
      failure = null;
      changed();
      const mine = await current();
      if (mine && mine.user.id !== userId) return finish('/');
      const o = readOther();
      // Another tab did this already: it is saved, so just open sign-in (#1146).
      if (!mine && o?.userId === userId && isBehind(client, userId)) {
        left.add(client);
        changed();
        return finish('/login');
      }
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
      failure = null;
      forgetOther();
      changed();
    },
  };
  return {
    ...methods,
    switchTo: async () => say(await methods.switchTo()),
    addAnother: async () => say(await methods.addAnother()),
  };
}
