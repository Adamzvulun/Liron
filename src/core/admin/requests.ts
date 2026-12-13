import type { SupabaseClient } from '@supabase/supabase-js';

export interface Request {
  id: string;
  name: string;
  email: string;
  learn: string | null;
  created_at: string;
}

export async function loadRequests(client: Pick<SupabaseClient, 'rpc'>): Promise<Request[]> {
  const { data, error } = await client.rpc('admin_requests');
  if (error) throw new Error(error.message);
  return (data ?? []) as Request[];
}

export async function declineRequest(client: Pick<SupabaseClient, 'rpc'>, id: string) {
  const { error } = await client.rpc('admin_decline_request', { p_id: id });
  if (error) throw new Error(error.message);
}
