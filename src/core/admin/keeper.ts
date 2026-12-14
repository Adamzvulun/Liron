import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Whether this account is on the keepers' list (admin_listed, #841). Any error is no (ADR 0067). */
export async function adminListed(client: Pick<SupabaseClient, 'rpc'>): Promise<boolean> {
  try {
    const { data, error } = await client.rpc('admin_listed');
    return !error && data === true;
  } catch {
    return false;
  }
}

/** Asked once per signed-in session; null while asking. */
export function useAdminListed(client: Pick<SupabaseClient, 'rpc'> | null | undefined) {
  const [listed, setListed] = useState<boolean | null>(client ? null : false);
  useEffect(() => {
    if (!client) return;
    let live = true;
    void adminListed(client).then((l) => live && setListed(l));
    return () => {
      live = false;
    };
  }, [client]);
  return listed;
}
