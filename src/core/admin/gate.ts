import type { SupabaseClient } from '@supabase/supabase-js';

/** The keeper's four sections (#913); each stacks the panels built before them. */
export const TABS = ['Home', 'People', 'Health', 'Tools'] as const;

/** Asks the database (is_admin, #839). Anything but a clear yes, an error included, is no. */
export async function isAdmin(client: Pick<SupabaseClient, 'rpc'>): Promise<boolean> {
  const { data, error } = await client.rpc('is_admin');
  return !error && data === true;
}

/** Where a key moves the chosen tab (arrows wrap; Home and End jump), or null for any other key. */
export function nextTab(key: string, at: number, n: number): number | null {
  if (key === 'ArrowRight' || key === 'ArrowDown') return (at + 1) % n;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (at + n - 1) % n;
  return key === 'Home' ? 0 : key === 'End' ? n - 1 : null;
}
