import type { SupabaseClient } from '@supabase/supabase-js';
import type { TestRoad } from '../subject.ts';

/** One subject's road for the Test tab, with its hall's address (null: no hall in the city yet). */
export interface TestSubject {
  id: string;
  place: string;
  hall: string | null;
  road: TestRoad;
}

/**
 * Saves a seeded state as the signed-in admin's own: the rpc takes no player (it acts for the
 * session's user), so there is nothing here to point at anyone else (ADR 0066).
 */
export async function saveSeed(
  client: Pick<SupabaseClient, 'rpc'>,
  subject: string,
  state: unknown,
): Promise<void> {
  const { error } = await client.rpc('save_subject_state', { p_subject: subject, p_state: state });
  if (error) throw new Error(`Couldn’t save ${subject}: ${error.message}`);
}

/** Stands the admin at step `n` of a road (0: the start; steps.length: the road finished). */
export const putAt = (client: Pick<SupabaseClient, 'rpc'>, s: TestSubject, n: number) =>
  saveSeed(client, s.id, s.road.seed(n));

/** Every road finished, one after the other; a failure says which were saved (a retry is safe). */
export async function unlockAll(client: Pick<SupabaseClient, 'rpc'>, all: readonly TestSubject[]) {
  const done: string[] = [];
  for (const s of all) {
    try {
      await putAt(client, s, s.road.steps.length);
    } catch (e) {
      const why = e instanceof Error ? e.message : 'Couldn’t save.';
      throw new Error(done.length ? `Saved ${done.join(', ')}; ${why}` : why, { cause: e });
    }
    done.push(s.id);
  }
}

/** The address of a door at a level, or null when that door takes no such level. */
export function practiceHref(s: TestSubject, door: string, level: number): string | null {
  const max = Object.hasOwn(s.road.levels, door) ? s.road.levels[door] : undefined;
  if (!s.hall || max === undefined || !Number.isInteger(level) || level < 1 || level > max)
    return null;
  return `${s.hall}?open=${encodeURIComponent(door)}&level=${level}`;
}
