import { useEffect, useState } from 'react';
import { supabase } from '../auth/supabase.ts';
import { Chart } from './charts.tsx';
import type { ErrorGroup } from './Errors.tsx';
import { Progress } from './Progress.tsx';
import { change, needs, weeks } from './home-needs.ts';
import type { Usage } from './usage-rows.ts';
import type { TABS } from './gate.ts';

export type Overview = {
  players: number;
  joined_7d: number;
  active_today: number;
  active_7d: number;
  active_30d: number;
  minutes_7d: number;
  days: { day: string; active: number; minutes: number; joined: number; errors: number }[];
};

type Day = Overview['days'][number];
type Tab = (typeof TABS)[number];

const sum = (days: Day[], key: 'minutes' | 'joined') => days.reduce((t, d) => t + d[key], 0);

type Loaded<T> = T | null | 'error';

/** The strip, the tiles and the graphs; a source still loading shows Checking…, and one that failed says so. */
export function HomeView({
  data,
  waiting,
  messages,
  errors,
  usage,
  go,
  now,
}: {
  data: Loaded<Overview>;
  waiting: Loaded<number>;
  /** Open messages. */
  messages: Loaded<number>;
  errors: Loaded<ErrorGroup[]>;
  usage: Loaded<Usage>;
  go: (tab: Tab) => void;
  now: number;
}) {
  if (data === null)
    return (
      <p className="place__loading" role="status">
        Counting…
      </p>
    );
  if (data === 'error') return <p role="alert">Couldn’t load the numbers. Try again later.</p>;
  const w = weeks(data.days, now);
  const tile = (name: string, value: number, before: number | null) => ({
    name,
    value,
    by: change(value, before),
  });
  const joined = w ? sum(w.now, 'joined') : data.joined_7d;
  const minutes = w ? sum(w.now, 'minutes') : data.minutes_7d;
  const tiles = [
    tile('Players', data.players, w ? data.players - joined : null),
    // A count of different players can't be rebuilt from the days, so no change is shown for it.
    tile('Active this week', data.active_7d, null),
    tile('Minutes this week', minutes, w && sum(w.before, 'minutes')),
    tile('New this week', joined, w && sum(w.before, 'joined')),
  ];
  const sources = [waiting, messages, errors, usage];
  const list = needs(
    typeof waiting === 'number' ? waiting : 0,
    Array.isArray(errors) ? errors : null,
    typeof usage === 'object' ? usage : null,
    now,
    typeof messages === 'number' ? messages : 0,
  );
  const failed = [
    waiting === 'error' && 'requests',
    messages === 'error' && 'messages',
    errors === 'error' && 'errors',
    usage === 'error' && 'limits',
  ].filter(Boolean);
  const days = (key: keyof Day) => data.days.map((d) => ({ day: d.day, value: d[key] as number }));
  const plural = (one: string, many: string) => (n: number) => `${n} ${n === 1 ? one : many}`;
  return (
    <div className="admin-home">
      <section className="admin-need" aria-labelledby="admin-need-h">
        <h2 id="admin-need-h">Needs you</h2>
        {sources.includes(null) && list.length === 0 ? (
          <p className="place__loading" role="status">
            Checking…
          </p>
        ) : list.length === 0 && failed.length === 0 ? (
          <p>Nothing needs you right now.</p>
        ) : (
          list.length > 0 && (
            <ul>
              {list.map((x) => (
                <li key={x.key}>
                  <button type="button" onClick={() => go(x.tab)}>
                    <span
                      className={`admin-need__n admin-need__n--${x.tone}${x.n.length > 2 ? ' admin-need__n--wide' : ''}`}
                    >
                      {x.n}
                    </span>
                    <span className="admin-need__text">
                      <strong>{x.title}</strong>
                      <span>{x.sub}</span>
                    </span>
                    <span aria-hidden="true">›</span>
                  </button>
                </li>
              ))}
            </ul>
          )
        )}
        {failed.map((f) => (
          <p key={String(f)} role="alert">
            Couldn’t check {f}.
          </p>
        ))}
      </section>
      <dl className="admin-stats__tiles">
        {tiles.map((t) => (
          <div key={t.name} className="admin-stats__tile">
            <dt>{t.name}</dt>
            <dd>
              {t.value.toLocaleString('en-US')}
              {t.by && (
                <p
                  className={`admin-stats__by${t.by.startsWith('▼') ? ' admin-stats__by--down' : ''}`}
                >
                  {t.by}
                  {t.by.startsWith('Same') ? '' : <span> vs last week</span>}
                </p>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="admin-stats__note">
        Days are UTC days; a window ends at the newest day any player is on.
      </p>
      <h2 className="admin-home__h">Last 30 days</h2>
      <div className="admin-home__charts">
        <Chart
          title="Active players a day"
          kind="area"
          column="Active players"
          fmt={plural('player', 'players')}
          days={days('active')}
        />
        <Chart
          title="Minutes played a day"
          kind="bars"
          column="Minutes"
          fmt={plural('minute', 'minutes')}
          days={days('minutes')}
        />
        <Chart
          title="New players a day"
          kind="bars"
          column="New players"
          fmt={plural('player', 'players')}
          days={days('joined')}
        />
        <Chart
          title="Errors a day"
          kind="bars"
          column="Errors"
          fmt={plural('error', 'errors')}
          days={days('errors')}
        />
      </div>
    </div>
  );
}

/** One rpc, read once; a failure is null (or 'error' for the overview) and never throws. */
function useRpc<T>(name: string, args?: object) {
  const [data, setData] = useState<Loaded<T>>(supabase ? null : 'error');
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    supabase
      .rpc(name, args)
      .then(({ data: d, error }) => live && setData(error || !d ? 'error' : (d as T)))
      .then(undefined, () => live && setData('error'));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- name and args never change
  }, []);
  return data;
}

export function Home({
  waiting,
  messages,
  go,
}: {
  waiting: Loaded<number>;
  messages: Loaded<number>;
  go: (tab: Tab) => void;
}) {
  const [now] = useState(Date.now);
  const data = useRpc<Overview>('admin_overview');
  const usage = useRpc<Usage>('admin_usage');
  const errors = useRpc<ErrorGroup[]>('admin_errors', { p_days: 1 });
  return (
    <>
      <HomeView
        data={data}
        waiting={waiting}
        messages={messages}
        errors={errors}
        usage={usage}
        go={go}
        now={now}
      />
      <Progress />
    </>
  );
}
