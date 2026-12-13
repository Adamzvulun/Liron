import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../auth/supabase.ts';
import { declineRequest, loadRequests, type Request } from './requests.ts';

/** null: still loading; 'error': the load failed. */
export function RequestsView({
  rows,
  asking,
  failed,
  onAsk,
  onDecline,
}: {
  rows: Request[] | null | 'error';
  asking: string | null;
  failed: boolean;
  onAsk: (id: string | null) => void;
  onDecline: (id: string) => void;
}) {
  if (rows === null) return <p className="place__loading">Loading requests…</p>;
  if (rows === 'error') return <p role="alert">Couldn’t load the requests. Try again later.</p>;
  return (
    <>
      <p>{rows.length} waiting</p>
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
                  <span>Decline {r.name}?</span>{' '}
                  <button type="button" className="admin__tab" onClick={() => onDecline(r.id)}>
                    Yes, decline
                  </button>{' '}
                  <button type="button" className="admin__tab" onClick={() => onAsk(null)}>
                    Keep
                  </button>
                </>
              ) : (
                <button type="button" className="admin__tab" onClick={() => onAsk(r.id)}>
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
  const [rows, setRows] = useState<Request[] | null | 'error'>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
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
  const decline = (id: string) => {
    if (!client) return;
    setAsking(null);
    setFailed(false);
    declineRequest(client, id)
      .then(() => setRows((r) => (Array.isArray(r) ? r.filter((x) => x.id !== id) : r)))
      .catch(() => setFailed(true));
  };
  return (
    <RequestsView
      rows={client ? rows : 'error'}
      asking={asking}
      failed={failed}
      onAsk={setAsking}
      onDecline={decline}
    />
  );
}
