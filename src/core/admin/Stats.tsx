import { useEffect, useState } from 'react';
import { supabase } from '../auth/supabase.ts';
import { Chart } from './charts.tsx';
import { Progress } from './Progress.tsx';
import { UsagePanel } from './Usage.tsx';

export type Overview = {
  players: number;
  joined_7d: number;
  active_today: number;
  active_7d: number;
  active_30d: number;
  minutes_7d: number;
  days: { day: string; active: number; minutes: number; joined: number; errors: number }[];
};

const TILES: [keyof Omit<Overview, 'days'>, string][] = [
  ['players', 'Players'],
  ['joined_7d', 'Joined in 7 days'],
  ['active_today', 'Active today'],
  ['active_7d', 'Active in 7 days'],
  ['active_30d', 'Active in 30 days'],
  ['minutes_7d', 'Minutes in 7 days'],
];

/** null: loading; 'error': the call failed. */
export function StatsView({ data }: { data: Overview | null | 'error' }) {
  if (data === null) return <p role="status">Counting…</p>;
  if (data === 'error') return <p role="alert">Couldn’t load the numbers. Try again later.</p>;
  return (
    <div className="admin-stats">
      <dl className="admin-stats__tiles">
        {TILES.map(([key, name]) => (
          <div key={key} className="admin-stats__tile">
            <dt>{name}</dt>
            <dd>{data[key].toLocaleString('en-US')}</dd>
          </div>
        ))}
      </dl>
      <p className="admin-stats__note">
        Days are UTC days; a window ends at the newest day any player is on.
      </p>
      <Chart
        title="Active players a day"
        kind="area"
        column="Active players"
        fmt={(n) => `${n} ${n === 1 ? 'player' : 'players'}`}
        days={data.days.map((d) => ({ day: d.day, value: d.active }))}
      />
      <Chart
        title="Minutes played a day"
        kind="bars"
        column="Minutes"
        fmt={(n) => `${n} ${n === 1 ? 'minute' : 'minutes'}`}
        days={data.days.map((d) => ({ day: d.day, value: d.minutes }))}
      />
      <UsagePanel />
    </div>
  );
}

export function Stats() {
  const [data, setData] = useState<Overview | null | 'error'>(supabase ? null : 'error');
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    supabase
      .rpc('admin_overview')
      .then(({ data: d, error }) => live && setData(error || !d ? 'error' : (d as Overview)))
      .then(undefined, () => live && setData('error'));
    return () => {
      live = false;
    };
  }, []);
  return (
    <>
      <StatsView data={data} />
      <Progress />
    </>
  );
}
