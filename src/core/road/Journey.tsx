// A hall's road as a screen of its own (#1532, docs/design/journey.md): the chapters, each step
// done, where you stand and the next three. It is a station of the hall (useStation); a step
// played again (replay.ts) is one more history entry on top of it, so Back returns here.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { StepBack } from '../city/PlaceScreen.tsx';
import { StationPicture } from '../places/StationPicture.tsx';
import type { PlaceId } from '../places/pictures.ts';
import { guardButtons, guardPage, guardTap } from '../player/useDialogFocus.ts';
import type { SubjectApi } from '../subject.ts';
import { Button } from '../ui/Button.tsx';
import { stoodAt } from '../messages/lastPlace.ts';
import { FailedCard } from '../ui/FailedCard.tsx';
import { Panel } from '../ui/Panel.tsx';
import { focusStation, isLost, moveFocus } from '../ui/screenFocus.ts';
import { journeyRows, rowsHolding, type JourneyChapter } from './journey.ts';
import { PlayingAgainContext, replayApi, type Again, type Replay } from './replay.ts';
import {
  HALL_DOOR,
  standingLine,
  type RoadAnswer,
  type RoadChapter,
  type RoadStep,
} from './road.ts';
import '../player/settings.css';
import './road.css';

/** What a subject's saved state says for its journey. */
export interface JourneyData {
  answer: RoadAnswer;
  steps: readonly RoadStep[];
  chapters: readonly RoadChapter[];
  done: (step: RoadStep) => boolean;
  /** Asked only of a finished step. */
  again: (step: RoadStep) => Again;
  /** Counted as done because the player started past it, but never done. */
  skipped?: (step: RoadStep) => boolean;
  /** Done and counted, but not yet played: its button doesn't say “again”. */
  unplayed?: (step: RoadStep) => boolean;
  /** The door behind which this skipped trial is taken now, for real; else undefined. */
  face?: (step: RoadStep) => string | undefined;
}

export interface JourneyProps {
  api: SubjectApi;
  /** Keeps its identity until the facts it reads with change. */
  read: (state: unknown) => JourneyData;
  /** The hall's name on the way back. */
  hall: string;
  place: PlaceId;
  onBack: () => void;
  /** Opens a door of the hall, or the hall itself. */
  onOpen: (door: string) => void;
  /** Opens a door on top of the journey: Back returns here. */
  onVisit: (door: string, stepId: string) => void;
  loading: string;
  failed: string;
  /** Shows a beat; a subject with its own script marks it up here. */
  text?: (words: string) => ReactNode;
}

/** What the journey keeps in its history entry: the rows left open, the step left for a room or to
 * play it again, and the step played on top. */
const entry = () =>
  (window.history.state ?? {}) as { open?: string[]; at?: string; replay?: string };
const replayed = () => entry().replay;

export function Journey({ api, read, loading, failed, ...rest }: JourneyProps) {
  const [loaded, setLoaded] = useState<{ state: unknown } | 'failed' | null>(null);
  useEffect(() => {
    let live = true;
    api.loadState().then(
      (state) => live && setLoaded({ state }),
      (error: unknown) => {
        console.error(error);
        if (live) setLoaded('failed');
      },
    );
    return () => {
      live = false;
    };
  }, [api]);
  const data = useMemo(
    () => (loaded && loaded !== 'failed' ? read(loaded.state) : null),
    [loaded, read],
  );
  if (data) return <Loaded api={api} data={data} {...rest} />;
  return (
    <>
      <StationPicture place={rest.place} />
      <StepBack to={rest.hall} onBack={rest.onBack} />
      {loaded === 'failed' ? (
        <FailedCard>{failed}</FailedCard>
      ) : (
        <p className="lesson__loading">{loading}</p>
      )}
    </>
  );
}

function Loaded({
  api,
  data,
  hall,
  place,
  onBack,
  onOpen,
  onVisit,
  text = (w) => w,
}: Omit<JourneyProps, 'read' | 'loading' | 'failed'> & { data: JourneyData }) {
  const { answer, steps, chapters, done, again, skipped = () => false, face } = data;
  const never = (s: RoadStep) => skipped(s) || !!data.unplayed?.(s);
  const here = answer.position?.index ?? -1;
  const journey = journeyRows(steps, chapters, done, here);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  /** The rows open: your chapter at first, later as they were left, with the step left in sight
   * even if its chapter has been finished, or folded into a ten, meanwhile. */
  const [shown, setShown] = useState<ReadonlySet<string>>(() => {
    const mine = journey.rows.flatMap((r) => ('here' in r && r.here ? [`c${r.number}`] : []));
    const { open = mine, at } = entry();
    return new Set([
      ...open,
      ...rowsHolding(
        journey.rows,
        steps.findIndex((s) => s.id === at),
      ),
    ]);
  });
  const [playing, setPlaying] = useState(replayed);
  const [round, setRound] = useState(0);
  const leaving = useRef(false);
  /** The step whose button takes the focus as the list shows again. */
  const [left] = useState(() => entry().at);
  const from = useRef(left);

  useEffect(() => {
    const onPop = () => {
      leaving.current = false;
      setPlaying(replayed());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const step = playing ? steps.find((s) => s.id === playing) : undefined;
  const found = step && done(step) ? again(step) : null;
  const replay = found === 'visit' ? null : found;
  const isPlaying = replay !== null;
  // What a message says it was sent from (#1555): the step played again, not the road's own.
  const where = isPlaying && step ? `chapter ${step.chapter}, ${step.title}` : 'your journey';
  useEffect(() => stoodAt(where), [where]);

  // It opens where you stand: the title has the focus, and your step is brought into sight.
  useEffect(() => {
    if (isPlaying || left) return;
    guardPage();
    // The panel it was opened from, closing, leaves the focus on the hall’s name.
    const at = document.activeElement;
    if (isLost(at) || at?.matches('h1')) moveFocus(title.current);
    const spot = root.current?.querySelector('[aria-current="step"]');
    const box = spot?.getBoundingClientRect();
    if (box && (box.bottom > window.innerHeight || box.top < 0))
      spot?.scrollIntoView({ block: 'center', behavior: 'instant' });
    // Once, as the list first shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Back from a step’s room, or from playing it again: the same rows open, its button focused.
  useLayoutEffect(() => {
    if (isPlaying || !from.current) return;
    const button = root.current?.querySelector<HTMLElement>(`[data-step="${from.current}"] button`);
    from.current = undefined;
    guardPage();
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [isPlaying]);
  useEffect(() => {
    if (isPlaying) from.current = playing;
  }, [isPlaying, playing]);

  // Both change the screen under the finger: a double tap’s second presses nothing on the new one.
  const back = useCallback(() => {
    guardTap();
    // Pressed twice before the first lands, it would leave the hall's journey too.
    if (leaving.current || !replayed()) return;
    leaving.current = true;
    window.history.back();
  }, []);
  const restart = useCallback(() => {
    guardTap();
    setRound((n) => n + 1);
  }, []);
  /** Writes into the journey's own entry what a reload or a way back finds. */
  const keep = (at: string) =>
    window.history.replaceState({ ...entry(), open: [...shown], at }, '');
  const play = (stepId: string) => {
    if (replayed()) return;
    keep(stepId);
    window.history.pushState({ ...(window.history.state as object), replay: stepId }, '');
    setRound((n) => n + 1);
    setPlaying(stepId);
  };

  if (replay)
    return (
      <Playing
        key={`${playing}:${round}`}
        api={api}
        replay={replay}
        place={replay.place ?? place}
        first={step !== undefined && never(step)}
        back={back}
        again={restart}
      />
    );

  const press = (key: string) =>
    setShown((was) => {
      const now = new Set(was);
      if (!now.delete(key)) now.add(key);
      return now;
    });

  /** A row that opens in place (the look of Settings' rows). */
  const row = (
    key: string,
    Title: 'h3' | 'h4',
    name: string,
    note: ReactNode,
    part: () => ReactNode,
  ) => {
    const open = shown.has(key);
    return (
      <div key={key}>
        <div className={`settings__row${open ? ' is-open' : ''}`}>
          <Title className="journey__chapter">
            <button
              type="button"
              className="settings__press"
              aria-expanded={open}
              aria-controls={`${id}-${key}`}
              aria-describedby={`${id}-${key}-note`}
              onClick={() => press(key)}
            >
              {name}
            </button>
          </Title>
          <small id={`${id}-${key}-note`} className="settings__note">
            {note}
          </small>
          <svg className="settings__arrow" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </div>
        {open && <div id={`${id}-${key}`}>{part()}</div>}
      </div>
    );
  };

  const count = (n: number) => (n === 1 ? 'step' : 'steps');
  const allDone = (n: number) => (
    <>
      <span aria-hidden="true">✓ </span>
      {n === 1 ? 'The one step done' : `All ${n} steps done`}
    </>
  );

  /** How many of these steps were passed over; a chapter lists all of them. */
  const passedOver = (c: JourneyChapter) =>
    c.list.filter((i) => steps[i] && skipped(steps[i])).length;
  /** The note of a chapter, or a ten, the player started past: it claims only what was done. */
  const startedPast = (did: number, of: number) =>
    did === 0
      ? 'Before your start'
      : `${did} of ${of} ${count(of)} done · the rest before your start`;
  const anySkipped = steps.some(skipped);

  const current = (s: RoadStep) => {
    const { now, waiting } = answer;
    const line = now.kind === 'step' ? now.step.invite : now.line;
    const door = now.kind === 'step' ? now.step.door : now.door;
    const ready = now.kind === 'step' && now.step.id === s.id;
    const held =
      waiting?.step.id === s.id
        ? waiting.line
        : now.kind === 'meanwhile' && now.why === 'closed'
          ? now.line
          : s.invite;
    return (
      <div className="road-next__done">
        <p className="road-next__kicker">You are here</p>
        <p className="road-next__title">{s.title}</p>
        <p className="road-next__beat">{text(ready ? s.invite : held)}</p>
        {ready ? (
          <Button onClick={() => onOpen(s.door)}>Go</Button>
        ) : (
          // With the road closed and only the hall to go to, the line above has said it all.
          !(now.kind === 'meanwhile' && now.why === 'closed' && door === HALL_DOOR) && (
            <Button onClick={() => onOpen(door)}>Next: {text(line.replace(/\.$/, ''))}</Button>
          )
        )}
      </div>
    );
  };

  const visit = (s: RoadStep, door = s.door) => {
    keep(s.id);
    onVisit(door, s.id);
  };

  /** The one button of a finished step, or none. */
  const wayOf = (s: RoadStep) => {
    const door = face?.(s);
    // Its title says “Trial: …” already, so the button's name doesn't say it twice.
    if (door)
      return {
        label: 'Face the trial',
        name: s.title.replace(/^Trial: /, ''),
        press: () => visit(s, door),
      };
    const way = s.kind === 'rank' ? null : again(s);
    if (!way) return null;
    const word = way === 'visit' ? 'Visit' : 'Play';
    return {
      name: s.title,
      label: never(s) ? word : `${word} again`,
      press: () => (way === 'visit' ? visit(s) : play(s.id)),
    };
  };

  const walked = (s: RoadStep) => {
    const way = wayOf(s);
    return (
      <div className="journey__step">
        <div>
          <span className="road__step">{s.title}</span>
          {s.beat && !skipped(s) && <span className="road__beat">{text(s.beat)}</span>}
        </div>
        {way && (
          <Button
            kind="plain"
            // Said outright: from a hidden part, a browser puts a space before the colon.
            aria-label={`${way.label}: ${way.name}`}
            onClick={way.press}
          >
            {way.label}
          </Button>
        )}
      </div>
    );
  };

  const chapter = (c: JourneyChapter, Title: 'h3' | 'h4') =>
    row(
      `c${c.number}`,
      Title,
      `Chapter ${c.number}: ${c.title}`,
      c.here
        ? `${c.done - passedOver(c)} of ${c.of} ${count(c.of)} done · you are here`
        : passedOver(c)
          ? startedPast(c.done - passedOver(c), c.of)
          : c.done === c.of
            ? allDone(c.of)
            : `${c.done} of ${c.of} ${count(c.of)} done early`,
      () => (
        <ol className="journey__steps">
          {c.list.map((i) => {
            const s = steps[i];
            if (!s) return null;
            return (
              <li
                key={s.id}
                value={i + 1}
                data-step={s.id}
                aria-current={i === here ? 'step' : undefined}
              >
                {i === here ? current(s) : walked(s)}
              </li>
            );
          })}
        </ol>
      ),
    );

  return (
    <>
      <StationPicture place={place} />
      <StepBack to={hall} onBack={onBack} />
      {/* A double tap's second presses nothing that moved under the finger. */}
      <div
        ref={root}
        onClickCapture={guardButtons}
        // Far along, the page has scrolled past the title that holds the focus: the first Tab
        // goes where the player is looking, not back to the top.
        onKeyDown={(e) => {
          if (e.key !== 'Tab' || e.shiftKey || e.target !== title.current) return;
          if (title.current.getBoundingClientRect().bottom > 0) return;
          const go = root.current?.querySelector<HTMLElement>('[aria-current="step"] button');
          if (!go) return;
          e.preventDefault();
          go.focus();
        }}
      >
        <Panel title="Your journey" className="settings journey" titleRef={title}>
          <p className="panel__note">
            {answer.questline} ·{' '}
            {here < 0
              ? anySkipped
                ? 'The end of the road'
                : standingLine(answer)
              : `step ${here + 1} of ${steps.length} · chapter ${journey.chapter} of ${journey.chapters}`}
          </p>
          <div className="journey__rows">
            {journey.rows.map((r) => {
              if (!('chapters' in r)) return chapter(r, 'h3');
              const [first, last] = [r.chapters[0]?.number, r.chapters.at(-1)?.number];
              const past = r.chapters.reduce((n, c) => n + passedOver(c), 0);
              return row(
                `t${first}`,
                'h3',
                `Chapters ${first} to ${last}`,
                past ? startedPast(r.steps - past, r.steps) : allDone(r.steps),
                () => <div className="journey__ten">{r.chapters.map((c) => chapter(c, 'h4'))}</div>,
              );
            })}
          </div>
          {journey.next.length > 0 && (
            <>
              <h3 className="road__part">Ahead</h3>
              <ol className="journey__steps journey__steps--ahead">
                {journey.next.map((i) => (
                  <li key={i} value={i + 1}>
                    {steps[i]?.title}
                  </li>
                ))}
              </ol>
              {journey.more > 0 && (
                <p className="road__more">
                  and {journey.more} more {count(journey.more)}
                </p>
              )}
            </>
          )}
          {here < 0 && (
            <p className="panel__note">
              {anySkipped
                ? 'You have reached the end of the road.'
                : 'You have walked the whole road.'}
            </p>
          )}
        </Panel>
      </div>
    </>
  );
}

/** A finished step played again: the lesson on the guard, under the line that says so. */
function Playing({
  api,
  replay,
  place,
  first,
  back,
  again,
}: {
  api: SubjectApi;
  replay: Replay;
  place: PlaceId;
  /** A step never done: nothing here is “again”. */
  first: boolean;
  back: () => void;
  again: () => void;
}) {
  // Both fixed as it opens: a lesson reads its api once.
  const [guarded] = useState(() => replayApi(api, replay.state));
  const [lesson] = useState(() => replay.render);
  const value = useMemo(() => ({ back, again, first }), [back, again, first]);
  useEffect(() => {
    // A key that opened this, held or doubled, takes nothing in it.
    guardPage();
    return focusStation();
  }, []);
  return (
    <>
      <StationPicture place={place} />
      <StepBack to="Your journey" onBack={back} />
      <p className="playing-again">
        {first ? 'Practice' : 'Playing again'}: your road stays where it is.
      </p>
      <PlayingAgainContext value={value}>{lesson(guarded)}</PlayingAgainContext>
    </>
  );
}
