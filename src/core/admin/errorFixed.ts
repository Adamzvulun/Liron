import type { SupabaseClient } from '@supabase/supabase-js';
import type { ErrorGroup } from './Errors.tsx';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Happening: seen in the last 24 hours. Quiet: not. */
export const isHappening = (g: ErrorGroup, now: number) => now - Date.parse(g.last_seen) < DAY_MS;

/** Marks one group fixed; true when the database took it. */
export async function markFixed(
  client: Pick<SupabaseClient, 'rpc'>,
  g: ErrorGroup,
): Promise<boolean> {
  try {
    const { error } = await client.rpc('admin_mark_error_fixed', {
      p_message: g.message,
      p_version: g.version,
    });
    return !error;
  } catch {
    return false;
  }
}
