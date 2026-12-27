import { LoadFailed } from './LoadFailed.tsx';
import { useEffect, useRef, useState, type Ref } from 'react';
import { supabase } from '../auth/supabase.ts';
import { ACHIEVEMENTS } from '../achievements/achievements.ts';
import { Chart } from './charts.tsx';
import { byDay, type PlayerHistory as History } from './history.ts';
import { dayText, NAMES } from './players.ts';
import type { Roads } from './progress.ts';

const PAGE = 20;
const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** The step each story is on, from the roads, and when it was last played, from the history. */
export function Where({
  roads,
  played,
  stale,
}: {
  roads: Roads;
  played?: History['played'];
  /** Asking for the roads again failed: these are from before. */
  stale?: boolean;
}) {
  const heading = <h3 className="admin-keeper__h">Where they are</h3>;
  // Not a status or an alert: the Roads section below already says both.
  if (typeof roads === 'string')
    return (
      <>
        {heading}
        <p className={roads === 'loading' ? 'admin__loading' : undefined}>
          {roads === 'loading' ? 'Finding where they are…' : 'Couldn’t load where they are.'}
        </p>
      </>
    );
  return (
    <>
      {heading}
      {/* The Roads section below raises the alert. */}
      {stale && <p>These may be out of date.</p>}
      <ul className="admin-cards">
        {roads.map((r) => {
          const day = r.step && played?.[r.subject];
          return (
            <li key={r.subject} className="admin-card">
              <p>
                <b>{NAMES[r.subject] ?? r.subject}</b>
                <br />
                {r.step ?? 'Not started'}
                {day && ` · last played ${dayText(day)}`}
              </p>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function HistoryView({
  history,
  failed,
  busy,
  onMore,
  headingRef,
  moreRef,
  listRef,
  onRetry,
}: {
  onRetry?: () => void;
  history: History | null;
  failed: boolean;
  busy: boolean;
  onMore: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
  moreRef?: Ref<HTMLButtonElement>;
  listRef?: Ref<HTMLDivElement>;
}) {
  const alert = failed && (
    <LoadFailed onRetry={onRetry}>Couldn’t load this player’s history.</LoadFailed>
  );
  const heading = (
    <h3 className="admin-keeper__h" ref={headingRef} tabIndex={-1}>
      History
    </h3>
  );
  if (!history)
    return (
      <>
        {heading}
        {alert || (
          <p className="admin__loading" role="status">
            Loading their history…
          </p>
        )}
      </>
    );
  const chart = (title: string, value: 'minutes' | 'xp', fmt: (n: number) => string) => (
    <Chart
      title={title}
      kind="bars"
      column={title}
      zone=""
      fmt={fmt}
      days={history.days.map((d) => ({ day: d.day, value: d[value] }))}
    />
  );
  const numbers = [
    ['Streak', plural(history.streak, 'day')],
    ['Days played', history.days_played.toLocaleString('en-US')],
    ['Minutes in all', history.minutes.toLocaleString('en-US')],
    ['Achievements earned', `${history.achievements} of ${ACHIEVEMENTS.length}`],
    ['Daily goal met', `${history.goal_days} of the last 30 days`],
  ];
  return (
    <>
      {heading}
      {history.days_played === 0 ? (
        <p>Hasn’t played yet.</p>
      ) : history.days.every((d) => !d.minutes && !d.xp) ? (
        <p>Nothing in the last 30 days.</p>
      ) : (
        <div className="admin-home__charts">
          {chart('Minutes', 'minutes', (n) => plural(n, 'minute'))}
          {chart('XP', 'xp', (n) => `${n.toLocaleString('en-US')} XP`)}
        </div>
      )}
      {history.events.length === 0 && <p>Nothing reached yet.</p>}
      {/* Live, so rows that join later (older ones, or a gift just given) are read out. */}
      <div ref={listRef} aria-live="polite">
        {byDay(history.events).map((g) => (
          <div key={g.day} className="admin__day">
            <h4 className="admin__dayhead">{dayText(g.day)}</h4>
            <ul className="admin__log">
              {g.rows.map((r) => (
                <li key={r.id} data-row={r.n} className="admin__entry" tabIndex={-1}>
                  <p>{r.text}</p>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {alert}
      {history.more && (
        <button
          ref={moreRef}
          type="button"
          className="admin__tab"
          // Not `disabled`: that drops keyboard focus.
          aria-disabled={busy || undefined}
          onClick={onMore}
        >
          Show more
        </button>
      )}
      <h3 className="admin-keeper__h">Numbers</h3>
      <dl className="admin-stats__tiles">
        {numbers.map(([name, value]) => (
          <div key={name} className="admin-stats__tile">
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** One player's history. The page is keyed by player, and a late answer for a closed one is dropped. */
export function PlayerHistory({
  player,
  roads,
  changes,
  staleRoads,
}: {
  player: string;
  roads: Roads;
  staleRoads?: boolean;
  /** Counts what the keeper did on this page: each one asks again. */
  changes: number;
}) {
  const [want, setWant] = useState({ limit: PAGE, tries: 0 });
  const [shown, setShown] = useState<{
    history: History;
    limit: number;
    changes: number;
  } | null>(null);
  // Which ask was answered last, so a new one takes the old failure words away and can bring them back.
  const [answered, setAnswered] = useState({ ask: '', ok: true });
  const asking = `${want.tries} ${changes}`;
  const heading = useRef<HTMLHeadingElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // The first row that "Show more" brought, when its button is about to go.
  const [focus, setFocus] = useState<{ row: number } | null>(null);
  const rows = useRef(0);
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    const failure = (e: unknown) => {
      if (!live) return;
      console.warn('player: history', e);
      setAnswered({ ask: asking, ok: false });
    };
    void Promise.resolve(
      supabase.rpc('admin_player_history', { p_id: player, p_limit: want.limit }),
    ).then(({ data, error }) => {
      if (error || !data) return failure(error);
      if (!live) return;
      const history = data as History;
      // The button leaves with the last page; its focus goes to what it brought.
      if (!history.more && more.current && document.activeElement === more.current)
        setFocus({ row: rows.current });
      rows.current = history.events.length;
      setShown({ history, limit: want.limit, changes });
      setAnswered({ ask: asking, ok: true });
    }, failure);
    return () => {
      live = false;
    };
  }, [player, want, changes, asking]);
  useEffect(() => {
    if (!focus) return;
    const row = list.current?.querySelector<HTMLElement>(`[data-row="${focus.row}"]`);
    (row ?? heading.current)?.focus();
  }, [focus]);
  const busy = !!supabase && answered.ask !== asking;
  const failed = !supabase || (!busy && !answered.ok);
  return (
    <>
      {/* A history from before the keeper’s last action may date a road that has since been reset. */}
      <Where
        roads={roads}
        stale={staleRoads}
        played={shown?.changes === changes ? shown.history.played : undefined}
      />
      <HistoryView
        history={shown?.history ?? null}
        failed={failed}
        busy={busy}
        headingRef={heading}
        moreRef={more}
        listRef={list}
        onRetry={supabase ? () => setWant((w) => ({ ...w, tries: w.tries + 1 })) : undefined}
        onMore={() => {
          if (busy || !shown) return; // a double tap asks once
          // After a failure this asks for the same page again.
          setWant((w) => ({ limit: shown.limit + PAGE, tries: w.tries + 1 }));
        }}
      />
    </>
  );
}
