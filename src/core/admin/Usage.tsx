import { useEffect, useState } from 'react';
import { supabase } from '../auth/supabase.ts';
import { rows, type Usage } from './usage-rows.ts';

/** Plain meters: a label, "value / cap" and a bar that stops at full. */
export function UsageView({ data }: { data: Usage | null | 'error' }) {
  if (data === null) return <p role="status">Checking limits…</p>;
  if (data === 'error') return <p role="alert">Couldn’t load the limits. Try again later.</p>;
  return (
    <section className="admin-usage" aria-labelledby="admin-usage-h">
      <h2 id="admin-usage-h">Money and limits</h2>
      {rows(data).map((r) => (
        <div key={r.label} className="admin-usage__row">
          <div className="admin-usage__label">
            <span>{r.label}</span>
            <span>
              {r.show(r.value)} / {r.show(r.cap)}
            </span>
          </div>
          <div
            role="meter"
            aria-label={r.label}
            aria-valuemin={0}
            aria-valuemax={r.cap}
            aria-valuenow={Math.min(r.value, r.cap)}
            aria-valuetext={`${r.show(r.value)} of ${r.show(r.cap)}`}
            className="admin-usage__meter"
          >
            <div
              className="admin-usage__bar"
              style={{ width: `${Math.min(100, (r.value / r.cap) * 100)}%` }}
            />
          </div>
        </div>
      ))}
      <p className="admin-stats__note">
        Players at their daily cap: {data.speech_at_cap} for Say it ({data.speech_cap} each),{' '}
        {data.song_at_cap} for Sing it ({data.song_cap} each).
      </p>
    </section>
  );
}

export function UsagePanel() {
  const [data, setData] = useState<Usage | null | 'error'>(supabase ? null : 'error');
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    supabase
      .rpc('admin_usage')
      .then(({ data: d, error }) => live && setData(error || !d ? 'error' : (d as Usage)))
      .then(undefined, () => live && setData('error'));
    return () => {
      live = false;
    };
  }, []);
  return <UsageView data={data} />;
}
