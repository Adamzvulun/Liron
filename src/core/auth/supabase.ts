import { AuthClient } from '@supabase/auth-js';
import { PostgrestClient } from '@supabase/postgrest-js';
import { loadAgain } from '../loadAgain.ts';
import { reloadIfStale } from '../staleTab.ts';
import { claimOf, deviceStorage, signedInId } from './accounts.ts';
import { needsNewPassword, readSupabaseConfig, type SupabaseConfig } from './config.ts';
import type { Db } from './db.ts';
import {
  addressToken,
  CHECK_MS,
  linkNotChecked,
  linkRefused,
  linkUnchecked,
  passing,
} from './linkError.ts';
import { forgetPasswordSet, passwordWasSet } from './passwordWish.ts';
import { isOwn, linkForAnother, ownSession, pageFetch } from './pageAccount.ts';

export const settings = readSupabaseConfig(import.meta.env);

/**
 * The account of an emailed link that waits to be taken in, '' for none (#1431): another account's,
 * in a browser that can say whether a tab would lose work to it. `supabase.auth.initialize()` then
 * takes it in.
 */
export const waitingLink =
  globalThis.navigator && 'locks' in navigator
    ? linkForAnother(globalThis.window?.location.hash ?? '')
    : '';

// Read as the page opens: auth-js clears the fragment once the sign-in service has answered, which
// can come before the app's first screen (#1780).
/**
 * The token of the emailed link that opened the page and wants a password; '' for none. A link
 * whose check failed stays in the address (`linkFetch`), so its entry is marked: reloaded once a
 * password is set, it asks no more.
 */
export const openedByLink = ((): string => {
  const hash = globalThis.window?.location.hash ?? '';
  if (!needsNewPassword(hash)) return '';
  const token = new URLSearchParams(hash.slice(1)).get('access_token') ?? '';
  const id = claimOf(token, 'sub');
  const { history } = window;
  const state = history?.state as Record<string, unknown> | null | undefined;
  if (state?.waymarkLink) return passwordWasSet(id) ? '' : token;
  history?.replaceState({ ...state, waymarkLink: true }, '');
  forgetPasswordSet(id);
  return token;
})();

/**
 * The account signed in as the page opened, which that link waits behind (#1440). Read here: the
 * screen that waits loads later, and another link can land in between.
 */
export const waitingBehind = signedInId();

/** A part loaded when first asked for, and shared from then on. A failed load isn't kept here. */
function later<T>(load: () => Promise<T>, failed?: (e: unknown) => void): () => Promise<T> {
  let part: Promise<T> | null = null;
  return () =>
    (part ??= load().catch((e: unknown) => {
      part = null;
      console.error('Waymark: a part of the database library didn’t load', e);
      failed?.(e);
      throw e;
    }));
}

/** Writes the link over in its own history entry: no token in the address or behind Back. */
function dropLink() {
  const { href } = window.location;
  window.history.replaceState(window.history.state, '', `${href.split('#')[0]}#`);
}

/**
 * `pageFetch` for sign-in. Once the service has said whose the address's token is, the link is
 * dropped (#1894). auth-js's `location.hash = ''` would keep that entry and add one; with the
 * empty `#` already there it does neither. A check that fails, or gets no answer in time, leaves
 * the link, which works once, for a reload, until a password signs in instead (#1917). Signed
 * out, a refused token is dropped too, and the sign-in page says why (#1686).
 */
const linkFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  const token = addressToken();
  const checks =
    !!token &&
    init?.method === 'GET' &&
    url.endsWith('/auth/v1/user') &&
    new Headers(init.headers).get('Authorization') === `Bearer ${token}`;
  if (!checks) {
    const answer = await pageFetch(input, init);
    const password = url.includes('/auth/v1/token?grant_type=password');
    if (answer.ok && password && linkUnchecked()) {
      await answer.clone().json();
      dropLink();
    }
    return answer;
  }
  try {
    // Signed out only. Signed in, there is no place to say it, and giving up would open the square
    // on the stored sign-in without a word or “Set your password”: it waits, with no limit.
    const signedIn = signedInId();
    const signal = signedIn ? init.signal : AbortSignal.timeout(CHECK_MS);
    const answer = await pageFetch(input, { ...init, signal });
    if (answer.ok) {
      // Read first: an answer that breaks off throws here, and the link stays.
      await answer.clone().json();
      dropLink();
    } else if (passing(answer.status)) linkNotChecked(token, 'busy');
    else if (!signedIn && (answer.status === 401 || answer.status === 403)) {
      linkRefused();
      dropLink();
    }
    return answer;
  } catch (e) {
    linkNotChecked(token, 'offline');
    throw e;
  }
};

const storagePart = loadAgain(() => import('@supabase/storage-js'));

// What `createClient` of @supabase/supabase-js does with its parts (ADR 0072). Read its
// SupabaseClient.ts again when the four packages are updated.
function connect({ url, publishableKey: key }: SupabaseConfig): Db {
  const base = new URL(url.endsWith('/') ? url : `${url}/`);
  const at = (path: string) => new URL(path, base).href;

  const auth = new AuthClient({
    url: at('auth/v1'),
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    // The name a signed-in player's session is kept under: another name signs everyone out.
    storageKey: `sb-${base.hostname.split('.')[0]}-auth-token`,
    storage: deviceStorage(),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    skipAutoInitialize: waitingLink !== '',
    flowType: 'implicit',
    fetch: linkFetch,
  });

  /** The player's token, renewed first if it has run out; the key when signed out. */
  const token = async () => (await auth.getSession()).data.session?.access_token ?? key;
  const signedFetch: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    if (!headers.has('apikey')) headers.set('apikey', key);
    if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${await token()}`);
    return pageFetch(input, { ...init, headers });
  };

  const rest = new PostgrestClient(at('rest/v1'), { schema: 'public', fetch: signedFetch });

  return {
    auth,
    from: rest.from.bind(rest),
    rpc: rest.rpc.bind(rest),
    live: later(async () => {
      const { RealtimeClient } = await import('@supabase/realtime-js');
      const live = new RealtimeClient(at('realtime/v1').replace(/^http/, 'ws'), {
        params: { apikey: key },
        // A line gets this page's account's token only: for another's, the key, as signed out.
        accessToken: async () => (await ownSession({ auth }))?.access_token ?? key,
        fetch: signedFetch,
      });
      // An open line is told of a renewed or dropped sign-in, or it is cut off with the old token.
      auth.onAuthStateChange((_event, session) => {
        const other = session && !isOwn(session.user.id);
        void live.setAuth(other ? key : session?.access_token);
      });
      return live;
      // A visit or a wire can't open without it, so a release that replaced it reloads (#990).
    }, reloadIfStale),
    // No reload: recordings are asked for inside a lesson, whose answers it would lose (staleTab.ts).
    files: later(async () => {
      const { StorageClient } = await storagePart();
      return new StorageClient(at('storage/v1'), {}, signedFetch);
    }),
  };
}

/**
 * The one database client for the app, or null when the build has no Supabase settings. The
 * session persists in localStorage, tokens refresh automatically, and links from emails are read
 * from the URL.
 */
export const supabase: Db | null = settings.ok ? connect(settings.config) : null;

export const missingConfig: string[] = settings.ok ? [] : settings.missing;
