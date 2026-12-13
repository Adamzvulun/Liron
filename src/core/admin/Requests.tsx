import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../auth/supabase.ts';
import { declineRequest, loadRequests, type SignUp } from './requests.ts';

/** null: still loading; 'error': the load failed. */
export function RequestsView({
  rows,
  asking,
  failed,
  onAsk,
  onDecline,
}: {
  rows: SignUp[] | null | 'error';
  asking: string | null;
  failed: boolean;
  /** `back`: the row to hand focus to when asking is cancelled. */
  onAsk: (id: string | null, back?: string) => void;
  onDecline: (id: string) => void;
}) {
  if (rows === null) return <p className="place__loading">Loading requests…</p>;
  if (rows === 'error') return <p role="alert">Couldn’t load the requests. Try again later.</p>;
  return (
    <>
      <h2 id="req-heading" tabIndex={-1}>
        {rows.length} waiting
      </h2>
      {failed && <p role="alert">Couldn’t decline that one. Try again.</p>}
      {rows.length === 0 ? (
        <p>No one is waiting.</p>
      ) : (
        <ul className="admin__list">
          {rows.map((r) => (
            <li key={r.id}>
              <strong>{r.name}</strong> · {r.email} · {r.learn ?? 'Didn’t say'} ·{' '}
              <time dateTime={r.created_at}>{r.created_at.slice(0, 10)}</time>{' '}
              {asking === r.id ? (
                <>
                  <span role="status">Decline {r.name}?</span>{' '}
                  <button
                    id={`req-yes-${r.id}`}
                    type="button"
                    className="admin__tab"
                    onClick={() => onDecline(r.id)}
                  >
                    Yes, decline
                  </button>{' '}
                  <button type="button" className="admin__tab" onClick={() => onAsk(null, r.id)}>
                    Keep
                  </button>
                </>
              ) : (
                <button
                  id={`req-decline-${r.id}`}
                  type="button"
                  className="admin__tab"
                  aria-label={`Decline ${r.name}`}
                  onClick={() => onAsk(r.id)}
                >
                  Decline
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function Requests({ client = supabase }: { client?: Pick<SupabaseClient, 'rpc'> | null }) {
  const [rows, setRows] = useState<SignUp[] | null | 'error'>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // The id to focus once the view has drawn: a clicked button unmounts, and focus must not fall to <body>.
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => {
    if (!client) return;
    let live = true;
    loadRequests(client)
      .then((r) => live && setRows(r))
      .catch(() => live && setRows('error'));
    return () => {
      live = false;
    };
  }, [client]);
  useEffect(() => {
    if (focus) document.getElementById(focus)?.focus();
  }, [focus, rows, asking]);
  const ask = (id: string | null, back?: string) => {
    setAsking(id);
    setFocus(id ? `req-yes-${id}` : back ? `req-decline-${back}` : null);
  };
  const decline = (id: string) => {
    if (!client) return;
    setAsking(null);
    setFailed(false);
    setFocus('req-heading');
    declineRequest(client, id)
      .then(() => setRows((r) => (Array.isArray(r) ? r.filter((x) => x.id !== id) : r)))
      .catch((e: unknown) => {
        // Declined elsewhere: show what is really there.
        if (e instanceof Error && e.message.includes('no such request')) {
          loadRequests(client).then(setRows, () => setFailed(true));
        } else setFailed(true);
      });
  };
  return (
    <RequestsView
      rows={client ? rows : 'error'}
      asking={asking}
      failed={failed}
      onAsk={ask}
      onDecline={decline}
    />
  );
}
