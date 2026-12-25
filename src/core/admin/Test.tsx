import { useEffect, useState } from 'react';
import type { Db } from '../auth/db.ts';
import { guardTap } from '../player/useDialogFocus.ts';
import { subjects } from '../../subjects/index.ts';
import { supabase } from '../auth/supabase.ts';
import { PLACE_PATHS } from '../city/layout.ts';
import { samplesShown, setSamples } from '../fellowship/samples.ts';
import { practiceHref, putAt, unlockAll, type TestSubject } from './test.ts';

/** What is being asked to confirm: the index of a step, the start or everything. */
export type Asking = number | 'start' | 'all' | null;

const buttonOf = (a: Exclude<Asking, null>) =>
  typeof a === 'number' ? `test-put-${a}` : `test-${a}`;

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
  onAt,
  onAsk,
  onDo,
  onDoor,
  onLevel,
  samples = false,
  onTakeAway,
}: {
  roads: TestSubject[] | null | 'error';
  at: string;
  asking: Asking;
  busy: boolean;
  said: string | null;
  failed: string | null;
  door: string;
  level: string;
  onAt: (id: string) => void;
  onAsk: (a: Asking) => void;
  onDo: (n: number | 'all') => void;
  onDoor: (d: string) => void;
  onLevel: (l: string) => void;
  /** Whether the samples are on. */
  samples?: boolean;
  onTakeAway?: () => void;
}) {
  if (roads === null) return <p className="place__loading">Loading the roads…</p>;
  if (roads === 'error') return <p role="alert">Couldn’t load the roads. Try again later.</p>;
  const s = roads.find((r) => r.id === at) ?? roads[0];
  if (!s) return <p>No subject has a road to test.</p>;
  const doors = Object.keys(s.road.levels);
  const href = practiceHref(s, door, Number(level));
  const max = s.road.levels[door];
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
      <div role="status">{said}</div>
      {failed && <p role="alert">{failed}</p>}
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
              disabled={busy}
              onClick={() => onAsk('start')}
            >
              Back to the start
            </button>
            <button
              id="test-all"
              type="button"
              className="admin__tab"
              disabled={busy}
              onClick={() => onAsk('all')}
            >
              Unlock everything
            </button>
            {samples && (
              <button type="button" className="admin__tab" disabled={busy} onClick={onTakeAway}>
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
                {d}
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
      {s.road.chapters.map((c) => (
        <section key={c.number} className="tool__chapter" aria-labelledby={`test-ch-${c.number}`}>
          <h3 id={`test-ch-${c.number}`}>
            {c.number}. {c.title}
          </h3>
          <ol className="tool__steps">
            {s.road.steps.flatMap((step, i) =>
              step.chapter === c.number
                ? [
                    <li key={step.id}>
                      <span className="tool__step">{step.title}</span>
                      {asking === i ? (
                        <Confirm
                          text={`Put ${s.place} at “${step.title}”? This replaces your own saved progress there and can’t be undone.`}
                          onYes={() => onDo(i)}
                          onKeep={() => onAsk(null)}
                        />
                      ) : (
                        <button
                          id={`test-put-${i}`}
                          type="button"
                          className="admin__tab"
                          aria-label={`Put me here: ${step.title}`}
                          disabled={busy}
                          onClick={() => onAsk(i)}
                        >
                          Put me here
                        </button>
                      )}
                    </li>,
                  ]
                : [],
            )}
          </ol>
        </section>
      ))}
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
  const [at, setAt] = useState('');
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [door, setDoor] = useState('');
  const [level, setLevel] = useState('1');
  const [focus, setFocus] = useState<string | null>(null);
  const [samples, setShown] = useState(false);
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
  useEffect(() => {
    let live = true;
    loadRoads().then(
      (r) => live && setRoads(r),
      () => live && setRoads('error'),
    );
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (focus) document.getElementById(focus)?.focus();
  }, [focus, asking, busy]);
  const s = Array.isArray(roads) ? (roads.find((r) => r.id === at) ?? roads[0]) : undefined;
  const doors = s ? Object.keys(s.road.levels) : [];
  const shownDoor = doors.includes(door) ? door : (doors[0] ?? '');

  const ask = (a: Asking) => {
    // The safe answer takes focus; Keep hands it back to the button that asked.
    // The buttons move under the finger: a double tap’s second presses nothing.
    guardTap();
    setFocus(a === null ? (asking === null ? null : buttonOf(asking)) : 'test-keep');
    setAsking(a);
  };
  const run = async (n: number | 'all') => {
    if (!client || !s || !Array.isArray(roads) || busy) return;
    setBusy(true);
    // Back to the button that asked, once it is enabled again.
    if (asking !== null) setFocus(buttonOf(asking));
    setAsking(null);
    setSaid(null);
    setFailed(null);
    try {
      if (n === 'all') {
        await unlockAll(client, roads);
        // Only once every road is saved.
        const on = await setSamples(client, true);
        if (on) setShown(true);
        setSaid(
          on
            ? 'Done: every step of every road is finished. Sample friends, challenges, achievements, titles, gear, furniture, wallpapers, floors and the roof now show on this device, for you only.'
            : 'Done: every step of every road is finished. This browser couldn’t switch the samples on.',
        );
      } else {
        await putAt(client, s, n);
        setSaid(
          n === 0
            ? `Done: ${s.place} is back at the start.`
            : `Done: you’re at “${s.road.steps[n]?.title}”.`,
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
    if (await setSamples(client, false)) {
      setShown(false);
      setSaid('Done: the samples are gone.');
      // Its button leaves with them.
      setFocus('test-all');
    } else setFailed('Couldn’t take the samples away. Try again.');
  };
  return (
    <TestView
      samples={samples}
      onTakeAway={() => void takeAway()}
      roads={client ? roads : 'error'}
      at={s?.id ?? at}
      asking={asking}
      busy={busy}
      said={said}
      failed={failed}
      door={shownDoor}
      level={level}
      onAt={(id) => {
        setAt(id);
        setAsking(null);
        setSaid(null);
        setFailed(null);
      }}
      onAsk={ask}
      onDo={(n) => void run(n)}
      onDoor={setDoor}
      onLevel={setLevel}
    />
  );
}
