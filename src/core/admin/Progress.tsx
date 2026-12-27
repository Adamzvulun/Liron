import { LoadFailed } from './LoadFailed.tsx';
import { useEffect, useState } from 'react';
import { subjects } from '../../subjects/index.ts';
import { supabase } from '../auth/supabase.ts';
import { NAMES } from './players.ts';
import { countRoads, type ProgressRow, type RoadCount } from './progress.ts';

type PlayerRoad = { subject: string; step: string | null; done: number; total: number };

/** One player's roads: a bar each, steps done of the road's steps (a road never started is empty). */
export function PlayerRoads({ roads }: { roads: readonly PlayerRoad[] }) {
  return (
    <ul className="admin-cards admin-roads">
      {roads.map((r) => {
        const finished = r.step === 'Finished';
        const pct = r.total ? Math.floor((r.done * 100) / r.total) : 0;
        return (
          <li key={r.subject} className="admin-card admin-roads__road">
            <div className="admin-usage__label">
              <b id={`road-${r.subject}`}>{NAMES[r.subject] ?? r.subject}</b>
              <span>{finished ? 'Done' : `${pct}%`}</span>
            </div>
            <progress
              className="admin-roads__bar"
              aria-labelledby={`road-${r.subject}`}
              aria-describedby={`road-step-${r.subject}`}
              value={r.done}
              max={r.total || 1}
            />
            <p id={`road-step-${r.subject}`} className="admin-roads__step">
              {r.step === null
                ? 'Not started'
                : finished
                  ? `All ${r.total} steps done`
                  : `${r.done} of ${r.total} steps done · now: ${r.step}`}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** null: loading; 'error': the call failed. */
export function ProgressView({
  roads,
  onRetry,
}: {
  roads: RoadCount[] | null | 'error';
  onRetry?: () => void;
}) {
  if (roads === null)
    return (
      <p className="admin__loading" role="status">
        Counting the roads…
      </p>
    );
  if (roads === 'error')
    return <LoadFailed onRetry={onRetry}>Couldn’t load the road numbers.</LoadFailed>;
  return (
    <div className="admin-progress">
      {roads.map((r) => {
        const rows = [...r.steps, r.finished].filter((s) => s.players > 0);
        // The roles are spelled out: with big text the CSS stacks the table, and some browsers then
        // forget it is one.
        return (
          <table key={r.subject} className="admin-progress__table" role="table">
            <caption>{NAMES[r.subject] ?? r.subject}: where players stand</caption>
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">
                  Step
                </th>
                <th scope="col" role="columnheader">
                  Players
                </th>
                <th scope="col" role="columnheader">
                  Stalled
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {rows.length === 0 ? (
                <tr role="row">
                  <td colSpan={3} role="cell">
                    No players on this road yet.
                  </td>
                </tr>
              ) : (
                rows.map((s) => (
                  <tr key={s.id} role="row">
                    <th scope="row" role="rowheader">
                      {s.title}
                    </th>
                    <td role="cell">{s.players}</td>
                    <td role="cell">{s === r.finished ? '–' : s.stalled}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        );
      })}
      <p className="admin-stats__note">Stalled: road last saved more than 7 UTC days ago.</p>
    </div>
  );
}

/** `round` moving asks again; a failed ask then leaves the numbers shown. */
export function Progress({ round = 0 }: { round?: number }) {
  const [roads, setRoads] = useState<RoadCount[] | null | 'error'>(supabase ? null : 'error');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    const failed = () => live && setRoads((old) => (old === null ? 'error' : old));
    supabase
      .rpc('admin_progress')
      .then(async ({ data, error }) => {
        const roads =
          error || !data
            ? 'error'
            : await countRoads(
                data as ProgressRow[],
                new Date().toISOString().slice(0, 10),
                subjects,
              );
        if (roads === 'error') failed();
        else if (live) setRoads(roads);
      })
      .then(undefined, failed);
    return () => {
      live = false;
    };
  }, [round, tries]);
  return (
    <ProgressView
      roads={roads}
      onRetry={
        supabase
          ? () => {
              setRoads(null);
              setTries((n) => n + 1);
            }
          : undefined
      }
    />
  );
}
