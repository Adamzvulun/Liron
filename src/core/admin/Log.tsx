import { LoadFailed } from './LoadFailed.tsx';
import { Fragment, useEffect, useState } from 'react';
import type { Db } from '../auth/db.ts';
import { supabase } from '../auth/supabase.ts';
import { groupByDay } from './logDays.ts';
import { STORIES } from './history.ts';
import { NAMES } from './players.ts';

export type LogEntry = {
  at: string;
  action: string;
  note: string | null;
  target_name: string | null;
};
type State = LogEntry[] | 'loading' | 'error';

/** Plain words for an action; one not listed is “Something else”, its own name small beside it. */
const WORDS: Partial<Record<string, string>> = {
  accept: 'Accepted a request',
  decline: 'Declined a request',
  ban: 'Switched their access off',
  unban: 'Switched their access on',
  delete: 'Deleted an account',
  gift: 'Gave a gift',
  reset_progress: 'Reset a road',
  error_fixed: 'Marked an error as fixed',
  error_unfixed: 'Brought back a fixed error',
  announcement_post: 'Posted a message',
  announcement_clear: 'Cleared the message',
  close_message: 'Closed a message',
  delete_message: 'Deleted a message',
  set_name: 'Changed their name',
  set_goal: 'Changed their daily goal, in minutes',
  set_stories: 'Changed their stories',
  // The switches' flips (#862).
  service_rest: 'Switched off',
  service_wake: 'Switched on',
};

/** A story's note holds its id. A name's is cut at every arrow, its own included, and each part
 * stands alone: two right-to-left names in one run would read backwards. */
function noteText(action: string, note: string) {
  if (action === 'reset_progress') return NAMES[note] ?? note;
  if (action === 'set_stories') return note.replace(/^\w+/, (id) => STORIES[id] ?? id);
  if (action !== 'set_name') return note;
  return note.split(' → ').map((part, i) => (
    <Fragment key={i}>
      {i > 0 && ' → '}
      <bdi>{part}</bdi>
    </Fragment>
  ));
}

const dayTitle = (at: string) =>
  new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const timeOf = (at: string) =>
  new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** What the list draws for each state: a dated timeline, a heading per day under Log. */
export function LogList({ state, onRetry }: { state: State; onRetry?: () => void }) {
  if (state === 'loading')
    return (
      <p className="admin__loading" role="status">
        Loading the log…
      </p>
    );
  if (state === 'error') return <LoadFailed onRetry={onRetry}>Couldn’t load the log.</LoadFailed>;
  if (state.length === 0) return <p>Nothing has been logged yet.</p>;
  return (
    <>
      <p className="admin__hint">Showing the latest 100</p>
      {groupByDay(state).map((g) => (
        <section key={g.day} className="admin__day" aria-labelledby={`log-${g.day}`}>
          <h3 id={`log-${g.day}`} className="admin__dayhead">
            {dayTitle(g.at)}
          </h3>
          <ul className="admin__log">
            {g.entries.map((e, i) => (
              <li key={`${e.at}-${i}`} className="admin__entry">
                <p>
                  <time dateTime={e.at}>{timeOf(e.at)}</time> ·{' '}
                  <strong>{WORDS[e.action] ?? 'Something else'}</strong>
                  {!WORDS[e.action] && <small> {e.action}</small>}
                </p>
                {e.target_name && <p>Player: {e.target_name}</p>}
                {e.note && <p dir="ltr">{noteText(e.action, e.note)}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export function Log({
  client = supabase,
  active = true,
}: {
  client?: Pick<Db, 'rpc'> | null;
  active?: boolean;
}) {
  const [state, setState] = useState<State>('loading');
  const [tries, setTries] = useState(0);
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
  }, [client, active, tries]);
  if (!client) return <p role="alert">Couldn’t reach the database.</p>;
  return (
    <>
      <h2 className="tool__head">Log</h2>
      <LogList
        state={state}
        onRetry={() => {
          setState('loading');
          setTries((n) => n + 1);
        }}
      />
    </>
  );
}
