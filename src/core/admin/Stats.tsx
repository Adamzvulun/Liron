import { useEffect, useState } from 'react';
import { supabase } from '../auth/supabase.ts';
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

const W = 300;
const H = 100;

/** Plain SVG bars of active players a day (UTC days), with the numbers in a hidden table. */
function Chart({ days }: { days: Overview['days'] }) {
  const max = Math.max(1, ...days.map((d) => d.active));
  const step = W / days.length;
  const total = days.reduce((n, d) => n + d.active, 0);
  const label = `Active players a day over the last ${days.length} UTC days: most ${max}, ${total} player-days in all.`;
  return (
    <figure className="admin-stats__chart">
      <figcaption>Active players a day, last {days.length} UTC days</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} preserveAspectRatio="none">
        <line x1="0" y1={H} x2={W} y2={H} className="admin-stats__axis" />
        {days.map((d, i) => {
          const h = (d.active / max) * (H - 4);
          return (
            <rect key={d.day} x={i * step + 1} y={H - h} width={step - 2} height={h}>
              <title>{`${d.day}: ${d.active} active, ${d.minutes} min`}</title>
            </rect>
          );
        })}
      </svg>
      <div className="admin-stats__ends" aria-hidden="true">
        <span>{days[0]?.day}</span>
        <span>{days[days.length - 1]?.day}</span>
      </div>
      <table className="visually-hidden">
        <caption>Active players and minutes by day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Active</th>
            <th scope="col">Minutes</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <th scope="row">{d.day}</th>
              <td>{d.active}</td>
              <td>{d.minutes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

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
      <Chart days={data.days} />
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
