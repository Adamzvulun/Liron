import type { SupabaseClient } from '@supabase/supabase-js';

/** Sends one admin rpc; any error throws, so a failed call is never shown as done. */
export async function send(
  client: Pick<SupabaseClient, 'rpc'>,
  fn: string,
  args?: Record<string, unknown>,
  signal?: AbortSignal,
) {
  const call = client.rpc(fn, args);
  const { error } = await (signal ? call.abortSignal(signal) : call);
  if (error) throw new Error(error.message);
}
