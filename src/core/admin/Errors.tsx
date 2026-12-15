import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Spark } from './charts.tsx';
import { supabase } from '../auth/supabase.ts';

export type ErrorGroup = {
  message: string;
  version: string;
  n: number;
  players: number;
  last_seen: string;
  route: string;
  example_id: number;
  /** Counts for the last 14 UTC days, oldest first. */
  per_day?: number[];
};
type Client = Pick<SupabaseClient, 'rpc'>;
type State = ErrorGroup[] | 'loading' | 'error';

function Stack({ client, id }: { client: Client; id: number }) {
  const [open, setOpen] = useState(false);
  const [stack, setStack] = useState<string | 'loading' | 'error'>('loading');
  useEffect(() => {
    if (!open || stack !== 'loading') return;
    let live = true;
    void Promise.resolve(client.rpc('admin_error_stack', { p_id: id })).then(
      ({ data, error }) => live && setStack(error ? 'error' : String(data ?? '(no stack)')),
      () => live && setStack('error'),
    );
    return () => {
      live = false;
    };
  }, [open, stack, client, id]);
  return (
    <>
      <button
        type="button"
        className="admin__tab"
        aria-expanded={open}
        aria-controls={`error-stack-${id}`}
        aria-describedby={`error-message-${id}`}
        onClick={() => {
          if (stack === 'error') {
            setStack('loading'); // a failed load retries on the next click and stays open
            setOpen(true);
          } else setOpen(!open);
        }}
      >
        Show stack
      </button>
      <div id={`error-stack-${id}`} hidden={!open}>
        {stack === 'loading' ? (
          <p role="status">Loading the stack…</p>
        ) : stack === 'error' ? (
          <p role="alert">Couldn’t load the stack.</p>
        ) : (
          <pre className="admin__stack">{stack}</pre>
        )}
      </div>
    </>
  );
}

/** What the list draws for each state; `client` is only used when a stack is opened. */
export function ErrorList({ state, client }: { state: State; client: Client }) {
  if (state === 'loading') return <p role="status">Loading errors…</p>;
  if (state === 'error')
    return <p role="alert">Couldn’t load the errors. Try again in a moment.</p>;
  if (state.length === 0) return <p>No errors in this time. Nice.</p>;
  return (
    <ul className="admin__errors" aria-label="Error groups">
      {state.map((g) => (
        <li key={`${g.message}\n${g.version}`} className="admin__error">
          <p>
            <strong id={`error-message-${g.example_id}`}>{g.message}</strong>
          </p>
          <p>
            Version {g.version} · {g.n} {g.n === 1 ? 'time' : 'times'} · {g.players}{' '}
            {g.players === 1 ? 'player' : 'players'}
          </p>
          {g.per_day && (
            <div className="admin__error-days">
              <p>
                <strong>{g.per_day.at(-1)}</strong> today ·{' '}
                <strong>{g.per_day.reduce((a, b) => a + b, 0)}</strong> in 14 days
              </p>
              <Spark counts={g.per_day} title={g.message} />
            </div>
          )}
          <p>
            Last seen <time dateTime={g.last_seen}>{new Date(g.last_seen).toLocaleString()}</time>{' '}
            on <code>{g.route}</code>
          </p>
          <Stack client={client} id={g.example_id} />
        </li>
      ))}
    </ul>
  );
}

export function Errors({ client = supabase }: { client?: Client | null }) {
  const [days, setDays] = useState(7);
  const [state, setState] = useState<State>('loading');
  useEffect(() => {
    if (!client) return;
    let live = true;
    void Promise.resolve(client.rpc('admin_errors', { p_days: days })).then(
      ({ data, error }) => live && setState(error ? 'error' : ((data ?? []) as ErrorGroup[])),
      () => live && setState('error'),
    );
    return () => {
      live = false;
    };
  }, [client, days]);
  if (!client) return <p role="alert">Couldn’t reach the database.</p>;
  return (
    <>
      <h2>Errors</h2>
      <div role="group" aria-label="Time window">
        {[7, 30].map((d) => (
          <button
            key={d}
            type="button"
            className="admin__tab"
            aria-pressed={days === d}
            onClick={() => {
              if (d === days) return; // same window: the effect would not rerun and loading would stick
              setState('loading');
              setDays(d);
            }}
          >
            {d} days
          </button>
        ))}
      </div>
      <ErrorList state={state} client={client} />
    </>
  );
}
