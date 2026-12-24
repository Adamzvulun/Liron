import { AuthClient } from '@supabase/auth-js';
import { PostgrestClient } from '@supabase/postgrest-js';
import { reloadIfStale } from '../staleTab.ts';
import { deviceStorage } from './accounts.ts';
import { readSupabaseConfig, type SupabaseConfig } from './config.ts';
import type { Db } from './db.ts';
import { isOwn, ownSession, pageFetch } from './pageAccount.ts';

const result = readSupabaseConfig(import.meta.env);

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

// Some browsers (Chrome before about 159) keep a failed import() for the life of the page, so the
// next try asks for the same built file under a new address, taken from their error.
// shortcut: Safari's error names no file, so there it waits for the next page load.
let lostStorage = '';
let storageTries = 0;
async function storagePart(): Promise<typeof import('@supabase/storage-js')> {
  try {
    if (!lostStorage) return await import('@supabase/storage-js');
    return await import(/* @vite-ignore */ `${lostStorage}?again=${++storageTries}`);
  } catch (e) {
    lostStorage = /https?:\/\/[^\s?]+\.js/.exec(String(e))?.[0] ?? lostStorage;
    throw e;
  }
}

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
    flowType: 'implicit',
    fetch: pageFetch,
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
export const supabase: Db | null = result.ok ? connect(result.config) : null;

export const missingConfig: string[] = result.ok ? [] : result.missing;
