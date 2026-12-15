import type { Session, SupabaseClient } from '@supabase/supabase-js';

// One other account kept on this device (#925, ADR 0067): the learning account and the keeper's
// account switch in a tap. It is kept in localStorage, where supabase-js keeps the current
// session, and nowhere else: the tokens go from this device to the same sign-in service only.

const KEY = 'waymark-other-account';
export const NEEDS_SIGN_IN = 'That account needs you to sign in again.';

export interface OtherAccount {
  userId: string;
  name: string;
  access_token: string;
  refresh_token: string;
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

function keep(session: Session, name: string): boolean {
  try {
    const o: OtherAccount = {
      userId: session.user.id,
      name,
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    };
    localStorage.setItem(KEY, JSON.stringify(o));
    return true;
  } catch {
    return false;
  }
}

/** Set while a switch runs, so the app doesn't treat the brief gap between accounts as signing out. */
let busy = false;
export const isSwitching = () => busy;

export type AccountClient = Pick<SupabaseClient, 'auth'>;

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
  const current = async () => (await client.auth.getSession()).data.session;
  const finish = async (to: string) => {
    await wipe().catch(() => {});
    reload(to);
    return null;
  };
  return {
    other() {
      const o = readOther();
      return o && o.userId !== userId ? { name: o.name } : null;
    },
    async switchTo() {
      const o = readOther();
      if (!o || o.userId === userId) return NEEDS_SIGN_IN;
      busy = true;
      try {
        const mine = await current();
        if (!mine) return NEEDS_SIGN_IN;
        if (!keep(mine, name())) return 'Couldn’t switch on this device. Try again.';
        const { data, error } = await client.auth.setSession(o);
        if (error || !data.session) {
          forgetOther();
          // A refused refresh can end the session in use too: put it back.
          if (!(await current())) await client.auth.setSession(mine).catch(() => {});
          return NEEDS_SIGN_IN;
        }
        return await finish('/');
      } catch {
        return 'Couldn’t switch. Try again.';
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
      return finish('/login');
    },
    forget: forgetOther,
  };
}
