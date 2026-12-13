import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../auth/supabase.ts';

export type LogEntry = {
  at: string;
  action: string;
  note: string | null;
  target_name: string | null;
};
type State = LogEntry[] | 'loading' | 'error';

/** What the list draws for each state. */
export function LogList({ state }: { state: State }) {
  if (state === 'loading') return <p role="status">Loading the log…</p>;
  if (state === 'error') return <p role="alert">Couldn’t load the log. Try again in a moment.</p>;
  if (state.length === 0) return <p>Nothing has been logged yet.</p>;
  return (
    <>
      <p>Showing the latest 100</p>
      <ul className="admin__log">
        {state.map((e, i) => (
          <li key={`${e.at}-${i}`} className="admin__entry">
            <p>
              <time dateTime={e.at}>{new Date(e.at).toLocaleString()}</time> ·{' '}
              <strong>{e.action}</strong>
            </p>
            {e.target_name && <p>Player: {e.target_name}</p>}
            {e.note && <p>{e.note}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}

export function Log({
  client = supabase,
  active = true,
}: {
  client?: Pick<SupabaseClient, 'rpc'> | null;
  active?: boolean;
}) {
  const [state, setState] = useState<State>('loading');
  useEffect(() => {
    if (!client || !active) return; // refetch each time the tab is shown
    let live = true;
    void Promise.resolve(client.rpc('admin_actions_list', { p_limit: 100 })).then(
      ({ data, error }) => live && setState(error ? 'error' : ((data ?? []) as LogEntry[])),
      () => live && setState('error'),
    );
    return () => {
      live = false;
    };
  }, [client, active]);
  if (!client) return <p role="alert">Couldn’t reach the database.</p>;
  return <LogList state={state} />;
}
