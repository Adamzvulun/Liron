import type { SupabaseClient } from '@supabase/supabase-js';

export const TABS = ['Requests', 'Stats', 'Players', 'Errors', 'Message', 'Test', 'Log'] as const;

/** Asks the database (is_admin, #839). Anything but a clear yes, an error included, is no. */
export async function isAdmin(client: Pick<SupabaseClient, 'rpc'>): Promise<boolean> {
  const { data, error } = await client.rpc('is_admin');
  return !error && data === true;
}
