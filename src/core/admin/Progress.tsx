import { useEffect, useState } from 'react';
import { subjects } from '../../subjects/index.ts';
import { supabase } from '../auth/supabase.ts';
import { countRoads, type ProgressRow, type RoadCount } from './progress.ts';

const NAMES: Record<string, string> = { morse: 'Morse road', arabic: 'Arabic road' };

/** null: loading; 'error': the call failed. */
export function ProgressView({ roads }: { roads: RoadCount[] | null | 'error' }) {
  if (roads === null) return <p role="status">Counting the roads…</p>;
  if (roads === 'error')
    return <p role="alert">Couldn’t load the road numbers. Try again later.</p>;
  return (
    <div className="admin-progress">
      {roads.map((r) => {
        const rows = [...r.steps, r.finished].filter((s) => s.players > 0);
        return (
          <table key={r.subject} className="admin-progress__table">
            <caption>{NAMES[r.subject] ?? r.subject}: where players stand</caption>
            <thead>
              <tr>
                <th scope="col">Step</th>
                <th scope="col">Players</th>
                <th scope="col">Stalled</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={3}>No players on this road yet.</td>
                </tr>
              ) : (
                rows.map((s) => (
                  <tr key={s.id}>
                    <th scope="row">{s.title}</th>
                    <td>{s.players}</td>
                    <td>{s === r.finished ? '–' : s.stalled}</td>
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

export function Progress() {
  const [roads, setRoads] = useState<RoadCount[] | null | 'error'>(supabase ? null : 'error');
  useEffect(() => {
    if (!supabase) return;
    let live = true;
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
        if (live) setRoads(roads);
      })
      .then(undefined, () => live && setRoads('error'));
    return () => {
      live = false;
    };
  }, []);
  return <ProgressView roads={roads} />;
}
