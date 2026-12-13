import type { SupabaseClient } from '@supabase/supabase-js';

/** Sends one admin rpc; any error throws, so a failed call is never shown as done. */
export async function send(
  client: Pick<SupabaseClient, 'rpc'>,
  fn: string,
  args?: Record<string, unknown>,
) {
  const { error } = await client.rpc(fn, args);
  if (error) throw new Error(error.message);
}
