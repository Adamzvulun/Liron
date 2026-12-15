import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../auth/supabase.ts';
import { initials } from './players.ts';
import { acceptRequest, declineRequest, loadRequests, type SignUp } from './requests.ts';

/** null: still loading; 'error': the load failed. */
export function RequestsView({
  rows,
  asking,
  failed,
  busy = null,
  note = null,
  onAsk,
  onAccept,
  onDecline,
}: {
  rows: SignUp[] | null | 'error';
  asking: string | null;
  failed: boolean;
  /** The row being accepted: its buttons are off until the answer comes. */
  busy?: string | null;
  /** A line about the last accept, such as that the address already had an account. */
  note?: string | null;
  /** `back`: the row to hand focus to when asking is cancelled. */
  onAsk: (id: string | null, back?: string) => void;
  onAccept?: (id: string) => void;
  onDecline: (id: string) => void;
}) {
  if (rows === null) return <p className="place__loading">Loading requests…</p>;
  if (rows === 'error') return <p role="alert">Couldn’t load the requests. Try again later.</p>;
  return (
    <>
      <h2 id="req-heading" tabIndex={-1}>
        {rows.length} waiting
      </h2>
      {failed && <p role="alert">Couldn’t do that one. Try again.</p>}
      {note && <p role="status">{note}</p>}
      {rows.length === 0 ? (
        <p>No one is waiting.</p>
      ) : (
        <ul className="admin-cards">
          {rows.map((r) => (
            <li key={r.id} className="admin-card">
              <div className="admin-card__top">
                <span className="admin-card__av" aria-hidden="true">
                  {initials(r.name)}
                </span>
                <div>
                  <h3>{r.name}</h3>
                  <p>{r.email}</p>
                  <p>
                    {r.learn ? (
                      <>
                        Wants to learn <b>{r.learn}</b>
                      </>
                    ) : (
                      'Didn’t say what they’d learn'
                    )}
                  </p>
                  <p className="admin-card__meta">
                    Asked <time dateTime={r.created_at}>{r.created_at.slice(0, 10)}</time>
                  </p>
                </div>
              </div>
              {asking === r.id ? (
                <div className="admin-card__btns">
                  <span role="status" className="admin-card__ask">
                    Decline {r.name}?
                  </span>
                  <button
                    id={`req-yes-${r.id}`}
                    type="button"
                    className="admin__tab"
                    onClick={() => onDecline(r.id)}
                  >
                    Yes, decline
                  </button>
                  <button type="button" className="admin__tab" onClick={() => onAsk(null, r.id)}>
                    Keep
                  </button>
                </div>
              ) : (
                <div className="admin-card__btns">
                  <button
                    id={`req-accept-${r.id}`}
                    type="button"
                    className="admin__tab admin__tab--primary"
                    aria-label={busy === r.id ? undefined : `Accept ${r.name}`}
                    disabled={busy === r.id}
                    onClick={() => onAccept?.(r.id)}
                  >
                    {busy === r.id ? 'Sending…' : 'Accept'}
                  </button>
                  <button
                    id={`req-decline-${r.id}`}
                    type="button"
                    className="admin__tab"
                    aria-label={`Decline ${r.name}`}
                    disabled={busy === r.id}
                    onClick={() => onAsk(r.id)}
                  >
                    Decline
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function Requests({
  client = supabase,
  onCount,
}: {
  client?: Pick<SupabaseClient, 'rpc' | 'auth'> | null;
  /** Told how many are waiting each time the list is known, or 'error' when it failed (the keeper's People badge and Home). */
  onCount?: (n: number | 'error') => void;
}) {
  const [rows, setRows] = useState<SignUp[] | null | 'error'>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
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
    if (Array.isArray(rows)) onCount?.(rows.length);
    else if (rows === 'error') onCount?.('error');
  }, [rows, onCount]);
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
    setNote(null);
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
  const accept = (id: string) => {
    if (!client || busy) return;
    setBusy(id);
    setFailed(false);
    setNote(null);
    setFocus('req-heading');
    client.auth
      .getSession()
      .then(({ data }) => {
        if (!data.session) throw new Error('signed out');
        return acceptRequest(id, data.session.access_token);
      })
      .then(({ already }) => {
        if (already) setNote('Already a player: no invite sent, and the request is cleared.');
        setRows((r) => (Array.isArray(r) ? r.filter((x) => x.id !== id) : r));
      })
      .catch((e: unknown) => {
        // Gone already (404): show what is really there.
        if (e instanceof Error && e.message.endsWith(' 404')) {
          loadRequests(client).then(setRows, () => setFailed(true));
        } else {
          setFailed(true);
          setFocus(`req-accept-${id}`);
        }
      })
      .finally(() => setBusy(null));
  };
  return (
    <RequestsView
      rows={client ? rows : 'error'}
      asking={asking}
      failed={failed}
      busy={busy}
      note={note}
      onAsk={ask}
      onAccept={accept}
      onDecline={decline}
    />
  );
}
