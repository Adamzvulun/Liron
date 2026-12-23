import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { deviceStorage } from './accounts.ts';
import { readSupabaseConfig } from './config.ts';
import type { Db } from './db.ts';
import { pageFetch } from './pageAccount.ts';

const result = readSupabaseConfig(import.meta.env);

const wrap = (client: SupabaseClient): Db => ({
  auth: client.auth,
  from: client.from.bind(client),
  rpc: client.rpc.bind(client),
  live: async () => client.realtime,
  files: async () => client.storage,
});

/**
 * The one Supabase client for the app, or null when the build has no Supabase settings.
 * Defaults (checked in auth-js 2.118): the session persists in localStorage, tokens refresh
 * automatically, and links from emails are read from the URL.
 */
export const supabase: Db | null = result.ok
  ? wrap(
      createClient(result.config.url, result.config.publishableKey, {
        auth: { storage: deviceStorage() },
        global: { fetch: pageFetch },
      }),
    )
  : null;

export const missingConfig: string[] = result.ok ? [] : result.missing;
