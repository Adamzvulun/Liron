import type { SupabaseClient } from '@supabase/supabase-js';

export interface SignUp {
  id: string;
  name: string;
  email: string;
  learn: string | null;
  created_at: string;
}

export async function loadRequests(client: Pick<SupabaseClient, 'rpc'>): Promise<SignUp[]> {
  const { data, error } = await client.rpc('admin_requests');
  if (error) throw new Error(error.message);
  return (data ?? []) as SignUp[];
}

export async function declineRequest(client: Pick<SupabaseClient, 'rpc'>, id: string) {
  const { error } = await client.rpc('admin_decline_request', { p_id: id });
  if (error) throw new Error(error.message);
}

/** Accept: our function emails the invite and clears the row; it reads the address itself. */
export async function acceptRequest(
  id: string,
  access: string,
  fetchFn: typeof fetch = (...a) => fetch(...a),
): Promise<{ already: boolean }> {
  const res = await fetchFn('/api/admin', {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'accept', id }),
  });
  if (!res.ok) throw new Error(`accept: ${res.status}`);
  const body = (await res.json().catch(() => ({}))) as { already?: unknown };
  return { already: body.already === true };
}

/** Switch a player's access off or on, or delete the account: our function holds the key. */
export async function manageUser(
  action: 'ban' | 'unban' | 'delete',
  user: string,
  access: string,
  fetchFn: typeof fetch = (...a) => fetch(...a),
): Promise<void> {
  const res = await fetchFn('/api/admin', {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, user }),
  });
  if (!res.ok) throw new Error(`${action}: ${res.status}`);
}
