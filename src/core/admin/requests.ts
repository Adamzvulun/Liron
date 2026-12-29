import type { Db } from '../auth/db.ts';
import { send } from './messageApi.ts';

export interface SignUp {
  id: string;
  name: string;
  email: string;
  learn: string | null;
  created_at: string;
}

export async function loadRequests(client: Pick<Db, 'rpc'>): Promise<SignUp[]> {
  const { data, error } = await client.rpc('admin_requests');
  if (error) throw new Error(error.message);
  return (data ?? []) as SignUp[];
}

export async function declineRequest(client: Pick<Db, 'rpc'>, id: string, signal?: AbortSignal) {
  await send(client, 'admin_decline_request', { p_id: id }, signal);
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
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetchFn('/api/admin', {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, user }),
    signal,
  });
  if (!res.ok) throw new Error(`${action}: ${res.status}`);
}
