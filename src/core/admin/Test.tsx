import { useEffect, useState, type MouseEvent } from 'react';
import type { Db } from '../auth/db.ts';
import { subjects } from '../../subjects/index.ts';
import { supabase } from '../auth/supabase.ts';
import { PLACE_PATHS } from '../city/layout.ts';
import { guardTap } from '../player/useDialogFocus.ts';
import { navigate } from '../router.ts';
import { hasDraft } from './draft.ts';
import { samplesShown, setSamples } from '../fellowship/samples.ts';
import { SignInAgain } from './SignInAgain.tsx';
import { LoadFailed } from './LoadFailed.tsx';
import {
  findSteps,
  keepTest,
  practiceHref,
  putAt,
  stepsOf,
  testKept,
  unlockAll,
  type Found,
  type TestSubject,
} from './test.ts';

/** What is being asked to confirm: a story's step (`<story>:<index>`), the start or everything. */
export type Asking = `${string}:${number}` | 'start' | 'all' | null;

/** The button that asked. A search shows both stories, so the other one's carry its name. */
const buttonOf = (a: Exclude<Asking, null>, subject?: string) => {
  if (a === 'start' || a === 'all') return `test-${a}`;
  const [story, n] = a.split(':');
  return story === subject ? `test-put-${n}` : `test-put-${story}-${n}`;
};

function Confirm({ text, onYes, onKeep }: { text: string; onYes: () => void; onKeep: () => void }) {
  return (
    <>
      {/* The buttons' description, so it is read as focus lands; a status filled on arrival isn't. */}
      <span id="test-ask" className="tool__ask">
        {text}
      </span>
      <button
        id="test-keep"
        type="button"
        className="admin__tab"
        aria-describedby="test-ask"
        onClick={onKeep}
      >
        Keep
      </button>
      <button type="button" className="admin__tab" aria-describedby="test-ask" onClick={onYes}>
        Yes, do it
      </button>
    </>
  );
}

/** null: still loading. */
export function TestView({
  roads,
  at,
  asking,
  busy,
  said,
  failed,
  door,
  level,
  q = '',
  onQ,
  onAt,
  onAsk,
  onDo,
  onDoor,
  onLevel,
  samples = false,
  onTakeAway,
  saidAt,
  onRetry,
}: {
  onRetry?: () => void;
  /** The step whose “Put me here” was answered: the answer shows under it. */
  saidAt?: string | null;
  roads: TestSubject[] | null | 'error';
  at: string;
  asking: Asking;
  busy: boolean;
  said: string | null;
  failed: string | null;
  door: string;
  level: string;
  /** What the search box holds. */
  q?: string;
  onQ: (q: string) => void;
  onAt: (id: string) => void;
  onAsk: (a: Asking) => void;
  /** `story`: a step's own, else the chosen one. */
  onDo: (n: number | 'all', story?: string) => void;
  onDoor: (d: string) => void;
  onLevel: (l: string) => void;
  /** Whether the samples are on. */
  samples?: boolean;
  onTakeAway?: () => void;
}) {
  if (roads === null) return <p className="place__loading">Loading the roads…</p>;
  if (roads === 'error') return <LoadFailed onRetry={onRetry}>Couldn’t load the roads.</LoadFailed>;
  const s = roads.find((r) => r.id === at) ?? roads[0];
  if (!s) return <p>No subject has a road to test.</p>;
  const doors = Object.keys(s.road.levels);
  const href = practiceHref(s, door, Number(level));
  const max = s.road.levels[door];
  const searching = q.trim() !== '';
  const found = searching ? findSteps(roads, q) : stepsOf(s);
  // Grouped as found: by story, then chapter.
  const groups = new Map<string, Found[]>();
  for (const f of found) {
    const key = `${f.story.id}-${f.step.chapter}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  /** Open is a real link, so a new tab works; a plain press keeps the list for the way back. */
  const open = (e: MouseEvent<HTMLAnchorElement>, key: string) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    keepTest({ q, subject: s.id, open: key });
    // Something half-written: the link loads as a page does, and the browser asks first.
    if (hasDraft()) return;
    e.preventDefault();
    const to = e.currentTarget.getAttribute('href') ?? '';
    // The second of a double tap presses nothing in the step.
    guardTap();
    navigate(to, { state: { fromKeeper: true } });
  };
  const here = found.some((f) => `${f.story.id}:${f.i}` === saidAt) ? saidAt : null;
  const answer = (
    <>
      {/* There before its words, so they are said (WCAG 4.1.3). */}
      <div id="test-said">
        <div role="status">{said}</div>
        {failed && <p role="alert">{failed}</p>}
      </div>
      <SignInAgain after={failed} />
    </>
  );
  const row = ({ story, i, number, step }: Found) => {
    const ask = `${story.id}:${i}` as const;
    const key = `${story.id}-${step.id}`;
    return (
      <li key={key}>
        <span className="tool__step">
          <span className="tool__number">{number}</span> {step.title}
        </span>
        {asking === ask ? (
          <Confirm
            text={`Put ${story.place} at “${step.title}”? This replaces your own saved progress there and can’t be undone.`}
            onYes={() => onDo(i, story.id)}
            onKeep={() => onAsk(null)}
          />
        ) : (
          <>
            {step.kind === 'rank' ? (
              <span>Given in the hall</span>
            ) : (
              story.hall && (
                <a
                  id={`test-open-${key}`}
                  className="admin__tab admin__tab--go"
                  href={`${story.hall}?step=${encodeURIComponent(step.id)}`}
                  aria-label={`Open: ${step.title}`}
                  onClick={(e) => open(e, key)}
                >
                  Open
                </a>
              )
            )}
            <button
              id={buttonOf(ask, s.id)}
              type="button"
              className="admin__tab"
              aria-label={`Put me here: ${step.title}`}
              aria-disabled={busy || undefined}
              onClick={() => onAsk(ask)}
            >
              Put me here
            </button>
          </>
        )}
        {here === ask && answer}
      </li>
    );
  };
  return (
    <div className="tool">
      <p className="tool__lede">
        These buttons change <strong>your own</strong> saved progress, on this account only.
      </p>
      <label className="tool__field">
        Subject
        <select value={s.id} onChange={(e) => onAt(e.target.value)} disabled={busy}>
          {roads.map((r) => (
            <option key={r.id} value={r.id}>
              {r.place}
            </option>
          ))}
        </select>
      </label>
      {!here && answer}
      <div className="tool__actions">
        {asking === 'all' || asking === 'start' ? (
          <Confirm
            text={
              asking === 'all'
                ? 'Finish every step of every road? This replaces your own saved progress in every place and can’t be undone. Sample friends, challenges, achievements, titles, gear, furniture, wallpapers, floors and the roof will show too, for you only.'
                : `Send ${s.place} back to the very start? This replaces your own saved progress there and can’t be undone.`
            }
            onYes={() => onDo(asking === 'all' ? 'all' : 0)}
            onKeep={() => onAsk(null)}
          />
        ) : (
          <>
            <button
              id="test-start"
              type="button"
              className="admin__tab"
              aria-disabled={busy || undefined}
              onClick={() => onAsk('start')}
            >
              Back to the start
            </button>
            <button
              id="test-all"
              type="button"
              className="admin__tab"
              aria-disabled={busy || undefined}
              onClick={() => onAsk('all')}
            >
              Unlock everything
            </button>
            {samples && (
              <button
                type="button"
                className="admin__tab"
                aria-disabled={busy || undefined}
                onClick={onTakeAway}
              >
                Take the samples away
              </button>
            )}
          </>
        )}
      </div>
      <h2 className="tool__head">Practice</h2>
      <p>Finishing a practice run saves that level onto your own progress.</p>
      <div className="tool__actions">
        <label className="tool__field">
          Door
          <select value={door} onChange={(e) => onDoor(e.target.value)}>
            {doors.map((d) => (
              <option key={d} value={d}>
                {s.road.doorNames?.[d] ?? d}
              </option>
            ))}
          </select>
        </label>
        <label className="tool__field">
          Level
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={max}
            value={level}
            onChange={(e) => onLevel(e.target.value)}
          />
        </label>
        {href ? (
          <a href={href} className="admin__tab admin__tab--go">
            Open the practice
          </a>
        ) : (
          <span>Pick a door and a level{max ? ` from 1 to ${max}` : ''}.</span>
        )}
      </div>
      <h2 className="tool__head">Steps</h2>
      <label className="tool__field">
        Find a step
        <input type="search" value={q} onChange={(e) => onQ(e.target.value)} />
      </label>
      {/* There before its words, so they are said (WCAG 4.1.3). */}
      <p className="tool__count" role="status">
        {searching &&
          (found.length
            ? `${found.length} ${found.length === 1 ? 'step' : 'steps'} found.`
            : 'No step found.')}
      </p>
      {[...groups].map(([key, list]) => {
        const first = list[0] as Found;
        const c = first.story.road.chapters.find((x) => x.number === first.step.chapter);
        return (
          <section key={key} className="tool__chapter" aria-labelledby={`test-ch-${key}`}>
            <h3 id={`test-ch-${key}`}>
              {searching && `${first.story.place} · `}
              {first.step.chapter}. {c?.title}
            </h3>
            <ol className="tool__steps">{list.map(row)}</ol>
          </section>
        );
      })}
    </div>
  );
}

const loadRoads = (): Promise<TestSubject[]> =>
  Promise.all(
    subjects.flatMap((s) =>
      s.testRoad
        ? [
            s.testRoad().then((road) => ({
              id: s.id,
              place: s.place,
              hall: s.building ? PLACE_PATHS[s.building] : null,
              road,
            })),
          ]
        : [],
    ),
  );

export function Test({ client = supabase }: { client?: Pick<Db, 'rpc' | 'auth'> | null }) {
  const [roads, setRoads] = useState<TestSubject[] | null | 'error'>(null);
  // As it was left for an opened step (#1554).
  const [kept] = useState(testKept);
  const [at, setAt] = useState(kept?.subject ?? '');
  const [q, setQ] = useState(kept?.q ?? '');
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [door, setDoor] = useState('');
  const [level, setLevel] = useState('1');
  const [focus, setFocus] = useState<string | null>(null);
  const [samples, setShown] = useState(false);
  const [saidAt, setSaidAt] = useState<string | null>(null);
  // The answer to a step’s “Put me here” comes onto the screen.
  useEffect(() => {
    if (saidAt && (said || failed))
      document.getElementById('test-said')?.scrollIntoView({ block: 'nearest' });
  }, [saidAt, said, failed]);
  useEffect(() => {
    if (!client) return;
    let live = true;
    samplesShown(client).then(
      (on) => live && setShown(on),
      (e: unknown) => console.warn('samples: the switch couldn’t be read', e),
    );
    return () => {
      live = false;
    };
  }, [client]);
  // Again on Try again.
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    loadRoads().then(
      (r) => live && setRoads(r),
      () => live && setRoads('error'),
    );
    return () => {
      live = false;
    };
  }, [tries]);
  useEffect(() => {
    if (focus) document.getElementById(focus)?.focus();
  }, [focus, asking, busy]);
  const loaded = Array.isArray(roads);
  useEffect(() => {
    if (!loaded || !kept) return;
    const link = document.getElementById(`test-open-${kept.open}`);
    link?.focus({ preventScroll: true });
    link?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [loaded, kept]);
  const s = Array.isArray(roads) ? (roads.find((r) => r.id === at) ?? roads[0]) : undefined;
  const doors = s ? Object.keys(s.road.levels) : [];
  const shownDoor = doors.includes(door) ? door : (doors[0] ?? '');

  const ask = (a: Asking) => {
    // The buttons keep the focus while a save runs, so a press can still reach here.
    if (busy) return;
    // The safe answer takes focus; Keep hands it back to the button that asked.
    setFocus(a === null ? (asking === null ? null : buttonOf(asking, s?.id)) : 'test-keep');
    setAsking(a);
  };
  const run = async (n: number | 'all', story = s?.id) => {
    if (!client || !Array.isArray(roads) || busy) return;
    const on = roads.find((r) => r.id === story);
    if (!on) return;
    setBusy(true);
    // Back to the button that asked, once it is enabled again.
    if (asking !== null) setFocus(buttonOf(asking, s?.id));
    setAsking(null);
    setSaid(null);
    setFailed(null);
    setSaidAt(n === 'all' || n === 0 || asking === 'start' ? null : `${on.id}:${n}`);
    try {
      if (n === 'all') {
        await unlockAll(client, roads);
        // Only once every road is saved.
        const shown = await setSamples(client, true);
        if (shown) setShown(true);
        setSaid(
          shown
            ? 'Done: every step of every road is finished. Sample friends, challenges, achievements, titles, gear, furniture, wallpapers, floors and the roof now show on this device, for you only.'
            : 'Done: every step of every road is finished. This browser couldn’t switch the samples on.',
        );
      } else {
        await putAt(client, on, n);
        setSaid(
          n === 0
            ? `Done: ${on.place} is back at the start.`
            : `Done: you’re at “${on.road.steps[n]?.title}”.`,
        );
      }
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'Couldn’t save. Try again.');
    }
    setBusy(false);
  };
  const takeAway = async () => {
    if (!client || busy) return;
    setSaid(null);
    setFailed(null);
    setSaidAt(null);
    if (await setSamples(client, false)) {
      setShown(false);
      setSaid('Done: the samples are gone.');
      // Its button leaves with them. Not `setFocus`: it may hold this id already.
      document.getElementById('test-all')?.focus();
    } else setFailed('Couldn’t take the samples away. Try again.');
  };
  return (
    <TestView
      samples={samples}
      saidAt={saidAt}
      onTakeAway={() => void takeAway()}
      roads={client ? roads : 'error'}
      onRetry={() => {
        setRoads(null);
        setTries((n) => n + 1);
      }}
      at={s?.id ?? at}
      asking={asking}
      busy={busy}
      said={said}
      failed={failed}
      door={shownDoor}
      level={level}
      q={q}
      onQ={(text) => {
        setQ(text);
        setAsking(null);
      }}
      onAt={(id) => {
        setAt(id);
        setAsking(null);
        setSaid(null);
        setFailed(null);
      }}
      onAsk={ask}
      onDo={(n, story) => void run(n, story)}
      onDoor={setDoor}
      onLevel={setLevel}
    />
  );
}
