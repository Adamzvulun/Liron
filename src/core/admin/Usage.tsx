import { LoadFailed } from './LoadFailed.tsx';
import { useEffect, useState } from 'react';
import { supabase } from '../auth/supabase.ts';
import { meterState, rows, type Usage } from './usage-rows.ts';

/** Meters: a label, "value of cap", a bar that stops at full and the percent used in words. */
export function UsageView({
  data,
  onRetry,
}: {
  data: Usage | null | 'error';
  onRetry?: () => void;
}) {
  if (data === null)
    return (
      <p className="admin__loading" role="status">
        Checking limits…
      </p>
    );
  if (data === 'error') return <LoadFailed onRetry={onRetry}>Couldn’t load the limits.</LoadFailed>;
  return (
    <section className="admin-usage" aria-labelledby="admin-usage-h">
      <h2 id="admin-usage-h">Usage and limits</h2>
      {rows(data).map((r) => {
        const m = meterState(r.value, r.cap);
        return (
          <div key={r.label} className="admin-usage__row">
            <div className="admin-usage__label">
              <span>{r.label}</span>
              <span>
                {r.show(r.value)} of {r.show(r.cap)}
              </span>
            </div>
            <div
              role="meter"
              aria-label={r.label}
              aria-valuemin={0}
              aria-valuemax={r.cap}
              aria-valuenow={Math.min(r.value, r.cap)}
              aria-valuetext={`${r.show(r.value)} of ${r.show(r.cap)}, ${m.pct}% used${m.word && `. ${m.word}`}`}
              className={`admin-usage__meter admin-usage__meter--${m.level}`}
            >
              <div className="admin-usage__bar" style={{ width: `${Math.min(100, m.pct)}%` }} />
              <span className="admin-usage__tick" aria-hidden="true" />
            </div>
            <p className="admin-usage__pct">
              {m.pct}% used{m.word && <strong> · {m.word}</strong>}
            </p>
          </div>
        );
      })}
      <p className="admin-stats__note">The tick on each bar marks 80%.</p>
      <p className="admin-stats__note">
        Players at their daily cap: {data.speech_at_cap} for Say it ({data.speech_cap} each),{' '}
        {data.song_at_cap} for Sing it ({data.song_cap} each).
      </p>
    </section>
  );
}

/** `show`: a limit to bring into sight, a new object each time it is asked for. */
export function UsagePanel({ show }: { show?: { label: string } | null }) {
  const [data, setData] = useState<Usage | null | 'error'>(supabase ? null : 'error');
  const [tries, setTries] = useState(0);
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
  }, [tries]);
  const loaded = typeof data === 'object' && data !== null;
  useEffect(() => {
    if (!show || !loaded) return;
    [...document.querySelectorAll('.admin-usage [role="meter"]')]
      .find((m) => m.getAttribute('aria-label') === show.label)
      ?.parentElement?.scrollIntoView({ block: 'center' });
  }, [show, loaded]);
  return (
    <UsageView
      data={data}
      onRetry={
        supabase
          ? () => {
              setData(null);
              setTries((n) => n + 1);
            }
          : undefined
      }
    />
  );
}
