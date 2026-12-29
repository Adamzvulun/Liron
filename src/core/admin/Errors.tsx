import { LoadFailed } from './LoadFailed.tsx';
import { useEffect, useRef, useState } from 'react';
import type { Db } from '../auth/db.ts';
import { Spark } from './charts.tsx';
import { supabase } from '../auth/supabase.ts';
import { isHappening, markFixed, unmarkFixed } from './errorFixed.ts';
import { waiting, within } from './noAnswer.ts';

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
type Client = Pick<Db, 'rpc'>;
type State = ErrorGroup[] | 'loading' | 'error';

const keyOf = (g: ErrorGroup) => `${g.message}\n${g.version}`;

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
        {/* After a failed load the next press asks again, so it still says Show. */}
        {open && stack !== 'error' ? 'Hide stack' : 'Show stack'}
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

/** Says which group was marked fixed, or brought back; focused then, as what had it is gone. */
export function DoneNote({
  message,
  back = null,
  noteRef,
}: {
  message: string | null;
  back?: string | null;
  noteRef?: React.Ref<HTMLParagraphElement>;
}) {
  return (
    <p role="status" tabIndex={-1} ref={noteRef}>
      {message ? `Marked “${message}” as fixed.` : (back ?? '')}
    </p>
  );
}

/** What the list draws for each state; `client` is only used when a stack is opened. */
export function ErrorList({
  state,
  client,
  now,
  fixing = null,
  undoing = false,
  failed = null,
  maybe = null,
  onFix = () => {},
  onRetry,
}: {
  onRetry?: () => void;
  state: State;
  client: Client;
  now: number;
  /** Key of the group being marked, and of one whose mark failed. */
  fixing?: string | null;
  undoing?: boolean;
  failed?: string | null;
  /** Key of one whose mark got no answer, and may have gone through. */
  maybe?: string | null;
  onFix?: (g: ErrorGroup) => void;
}) {
  if (state === 'loading')
    return (
      <p className="admin__loading" role="status">
        Loading errors…
      </p>
    );
  if (state === 'error')
    return <LoadFailed onRetry={onRetry}>Couldn’t load the errors.</LoadFailed>;
  if (state.length === 0) return <p>No errors in this time. Nice.</p>;
  return (
    <ul className="admin__errors" aria-label="Error groups">
      {state.map((g) => (
        <li key={keyOf(g)} className="admin__error">
          <p>
            <strong id={`error-message-${g.example_id}`}>{g.message}</strong>{' '}
            <span className="admin__tag">{isHappening(g, now) ? 'Happening' : 'Quiet'}</span>
          </p>
          <p>
            Version {g.version} · {g.n} {g.n === 1 ? 'time' : 'times'} · {g.players}{' '}
            {g.players === 1 ? 'player' : 'players'}
          </p>
          {g.per_day?.length ? (
            <div className="admin__error-days">
              <p>
                <strong>{g.per_day.at(-1)}</strong> today ·{' '}
                <strong>{g.per_day.reduce((a, b) => a + b, 0)}</strong> in 14 days
              </p>
              <Spark counts={g.per_day} />
            </div>
          ) : null}
          <p>
            Last seen{' '}
            <time dateTime={g.last_seen}>
              {new Date(g.last_seen).toLocaleString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </time>{' '}
            on <code>{g.route}</code>
          </p>
          <Stack client={client} id={g.example_id} />{' '}
          <button
            type="button"
            className="admin__tab"
            aria-describedby={`error-message-${g.example_id}`}
            // Not `disabled`: that drops keyboard focus while it is on its way.
            aria-disabled={fixing !== null || undoing || undefined}
            onClick={() => onFix(g)}
          >
            {fixing === keyOf(g) ? 'Marking…' : 'Mark as fixed'}
          </button>
          {failed === keyOf(g) && <p role="alert">Couldn’t mark it fixed. Try again.</p>}
          {maybe === keyOf(g) && <p role="alert">No answer. It may have been marked fixed.</p>}
        </li>
      ))}
    </ul>
  );
}

export function Errors({ client = supabase }: { client?: Client | null }) {
  const [days, setDays] = useState(7);
  const [state, setState] = useState<State>('loading');
  const [now] = useState(Date.now);
  const [fixing, setFixing] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [maybe, setMaybe] = useState<string | null>(null);
  const [done, setDone] = useState<ErrorGroup | null>(null);
  const [back, setBack] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [unsaid, setUnsaid] = useState<'refused' | 'noAnswer' | null>(null);
  // An Undo answered, or not (`sure`), waiting for the list to be read again.
  const after = useRef<{ g: ErrorGroup; sure: boolean } | null>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (done || back) doneRef.current?.focus(); // the card or Undo the focus was on is gone
  }, [done, back]);
  const fix = (g: ErrorGroup) => {
    if (!client || fixing || undoing) return;
    setFixing(keyOf(g));
    setFailed(null);
    setMaybe(null);
    setBack(null);
    setUnsaid(null);
    void markFixed(client, g, waiting()).then(async (said) => {
      // With no answer the list tells: a group that left it was marked.
      const ok = said === 'noAnswer' ? (await listed(client, g)) === false : said;
      setFixing(null);
      if (ok) setDone(g);
      if (ok) setState((s) => (Array.isArray(s) ? s.filter((x) => keyOf(x) !== keyOf(g)) : s));
      else if (said === 'noAnswer') setMaybe(keyOf(g));
      else setFailed(keyOf(g));
    });
  };
  /** Whether a fresh read of the list holds the group; null when it can’t be read. */
  const listed = async (db: Client, g: ErrorGroup) => {
    try {
      const signal = waiting();
      const call = db.rpc('admin_errors', { p_days: days }).abortSignal(signal);
      const { data, error } = await within(call, signal);
      if (error) throw new Error(error.message);
      return ((data ?? []) as ErrorGroup[]).some((x) => keyOf(x) === keyOf(g));
    } catch (e) {
      console.warn('errors: reading them again', e);
      return null;
    }
  };
  const undo = () => {
    if (!client || !done || fixing || undoing) return;
    const g = done;
    setUndoing(true);
    setUnsaid(null);
    void unmarkFixed(client, g, waiting()).then((said) => {
      if (!said) {
        setUndoing(false);
        return setUnsaid('refused');
      }
      after.current = { g, sure: said === true };
      setState('loading');
      setTries((n) => n + 1); // the list is read again, the group in its place
    });
  };
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!client) return;
    let live = true;
    // Only the list just read says what may be claimed: the group may be older than the time shown.
    const read = (list: ErrorGroup[] | 'error') => {
      if (!live) return;
      setState(list);
      if (!after.current) return;
      const { g, sure } = after.current;
      after.current = null;
      setUndoing(false);
      const here = list !== 'error' && list.some((x) => keyOf(x) === keyOf(g));
      if (!sure && !here) return setUnsaid('noAnswer');
      setDone(null);
      setBack(
        list === 'error'
          ? 'It’s undone.'
          : here
            ? `Brought “${g.message}” back.`
            : `“${g.message}” is no longer marked as fixed. It wasn’t seen in the last ${days} days.`,
      );
    };
    const signal = waiting(); // a list that never comes gives Try again, not “Loading” for good
    const call = client.rpc('admin_errors', { p_days: days }).abortSignal(signal);
    void within(call, signal).then(
      ({ data, error }) => read(error ? 'error' : ((data ?? []) as ErrorGroup[])),
      () => read('error'),
    );
    return () => {
      live = false;
    };
  }, [client, days, tries]);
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
      <div className="tool__actions admin__done">
        <DoneNote message={done?.message ?? null} back={back} noteRef={doneRef} />
        {done && (
          <button
            type="button"
            className="admin__tab"
            aria-disabled={undoing || !!fixing || undefined}
            onClick={undo}
          >
            {undoing ? 'Undoing…' : 'Undo'}
          </button>
        )}
      </div>
      {done && unsaid === 'refused' && <p role="alert">Couldn’t undo it. Try again.</p>}
      {done && unsaid === 'noAnswer' && <p role="alert">No answer. It may have been undone.</p>}
      <ErrorList
        state={state}
        client={client}
        now={now}
        fixing={fixing}
        undoing={undoing}
        failed={failed}
        maybe={maybe}
        onFix={fix}
        onRetry={() => {
          setState('loading');
          setTries((n) => n + 1);
        }}
      />
    </>
  );
}
