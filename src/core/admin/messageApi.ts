import type { SupabaseClient } from '@supabase/supabase-js';

/** Sends one admin rpc; any error throws, so a failed call is never shown as done. */
export async function send(
  client: Pick<SupabaseClient, 'rpc'>,
  fn: string,
  args?: Record<string, unknown>,
  signal?: AbortSignal,
) {
  const call = client.rpc(fn, args);
  // The client waits for the sign-in token before it fetches, which the signal alone can't cut off.
  const late = new Promise<never>((_, no) =>
    signal?.addEventListener('abort', () => no(new Error('AbortError'))),
  );
  const { error } = await Promise.race([signal ? call.abortSignal(signal) : call, late]);
  if (error) throw new Error(error.message);
}
