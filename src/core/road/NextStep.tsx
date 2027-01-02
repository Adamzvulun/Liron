// The first button at the end of every session, trial and round (docs/game/the-road.md §6):
// "Next: ⟨the road's next step⟩", going straight to that step's door, under the title and the
// line of story of any step this session finished. Outside a hall it shows nothing, or only the
// screen’s own button if it was given that one (`again`). A step played again (replay.ts) ends
// with that screen's two buttons instead.
// What comes more than about a second after the result is up goes below the screen's buttons
// instead (#1412).
import {
  useCallback,
  useContext,
  useEffect,
  Fragment,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { HALL_DOOR } from './road.ts';
import { RoadHereContext, useAfresh, type RoadHere, type RoadReading } from './roadHere.ts';
import { PlayAgainButtons } from './PlayAgainButtons.tsx';
import { usePlayingAgain } from './replay.ts';
import { Button } from '../ui/Button.tsx';
import { NotSaved } from '../ui/NotSaved.tsx';
import { claimSaves } from '../ui/savesClaim.ts';
import { ContractPaid } from '../player/ContractPaid.tsx';
import { leaveResult, paidLine } from '../player/paidContracts.ts';
import { endOf, isCard, useBelow } from './useBelow.ts';
import { DOUBLE_PRESS_MS, guardPage, guardTap, holdTaps } from '../player/useDialogFocus.ts';
import { focusStation } from '../ui/screenFocus.ts';
import { questWords, stoodAt } from '../messages/lastPlace.ts';
import './road.css';

/** The hall's side: remembers what was done when a door was opened. */
export function RoadGuide({
  view,
  loadState,
  read,
  go,
  text,
  names,
  visiting = false,
  stale,
  saves,
  children,
}: Omit<RoadHere, 'before' | 'again'> & {
  /** What each door is called, for a message sent from behind it (#1555). */
  names: Readonly<Record<string, string>>;
  /** A room opened from the journey is no part of the road's current chapter. */
  visiting?: boolean;
  children: ReactNode;
}) {
  const [before, setBefore] = useState<{ view: string; ids: ReadonlySet<string> } | null>(null);
  // Read once per door, not again when `read` changes: the road's facts can arrive mid-session,
  // and a step finished by then would never be announced (review, 2026-11-19).
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  useEffect(() => {
    let live = true;
    void loadState().then(
      (state) =>
        live && setBefore({ view, ids: new Set(reader.current(state).done.map((s) => s.id)) }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [view, loadState]);
  // A door opened from a result screen is a new opening, even onto the same view.
  const [opened, setOpened] = useState(0);
  const again = useCallback(() => setOpened((n) => n + 1), []);
  const onward = useCallback(
    (door: string) => {
      again();
      go(door);
    },
    [again, go],
  );
  useEffect(() => {
    // A key that opened this round, held or doubled, takes nothing in it.
    guardPage();
    leaveResult();
    return focusStation();
  }, [view, opened]);
  // Where a message says it was sent from (#1555), read again for each opening.
  useEffect(() => {
    let live = true;
    const name = names[view] ?? '';
    if (visiting) return stoodAt(`${name}, from your journey`);
    let leave = () => {};
    void loadState().then(
      (state) => {
        if (live) leave = stoodAt(questWords(reader.current(state).answer, view, name));
      },
      () => {},
    );
    return () => {
      live = false;
      leave();
    };
  }, [view, opened, loadState, names, visiting]);
  const seen = useCallback(
    (ids: ReadonlySet<string>) =>
      setBefore((b) => (b?.view === view ? { view, ids: new Set([...b.ids, ...ids]) } : b)),
    [view],
  );
  const here = useMemo<RoadHere>(
    () => ({
      view,
      before: before?.view === view ? before.ids : null,
      loadState,
      read,
      go: onward,
      again,
      seen,
      text,
      stale,
      saves,
    }),
    [view, before, loadState, read, onward, again, seen, text, stale, saves],
  );
  return <RoadHereContext value={here}>{children}</RoadHereContext>;
}

/**
 * Put it just before a result screen's own first button. `onHere` starts this screen's next
 * round, for when the road's next step is the screen the player is already on.
 *
 * With `again` (the words of the screen's own button) it draws that button too, and for that
 * step on this screen draws it alone: a second one, naming the step, promised what the round
 * doesn't give yet (#1404).
 *
 * `told` is a paragraph the screen has already shown: a finished step doesn't say it twice.
 */
export function NextStep({
  onHere,
  again,
  told,
}: {
  onHere?: () => void;
  again?: string;
  told?: string;
}) {
  const here = useContext(RoadHereContext);
  const playing = usePlayingAgain();
  const afresh = useAfresh();
  const [now, setNow] = useState<RoadReading | null>(null);
  /** The steps this screen announces, fixed when it reads the road (it tells the hall, below). */
  const [finished, setFinished] = useState<RoadReading['done'] | null>(null);
  const loadState = here?.loadState;
  const read = here?.read;
  // What the hall knew at the door, and how to tell it what this screen announced: read when the
  // road is, so the announcement is fixed then and the next round doesn't repeat it (review,
  // 2026-11-19).
  const hall = useRef({ before: here?.before ?? null, seen: here?.seen });
  const announced = useRef(false);
  // What isn’t here within a second goes below the result’s buttons, not between them (#1412).
  const mark = useRef<HTMLSpanElement>(null);
  const below = useBelow(mark, () => !!now);
  // Only the way on is gold, and a button already there keeps its look.
  const gold = useMemo(() => !!below?.querySelector('.btn--main'), [below]);
  // A contract not yet said goes under what comes late: in a row of buttons its line would push
  // it. Said already, it stays. Only in a card: the Koch result keeps a place for it.
  const paidGoes = useMemo(() => !!below && isCard(below) && !paidLine(), [below]);
  // The result takes the last press's place: the second of a double tap leaves nothing (#1412).
  useEffect(() => {
    guardTap();
  }, []);
  useEffect(() => {
    hall.current = { before: here?.before ?? null, seen: here?.seen };
  }, [here?.before, here?.seen]);
  useEffect(() => {
    if (!loadState || !read) return;
    let live = true;
    // After this render's own effects, so a save the result screen starts is waited for.
    const wait = setTimeout(() => {
      void loadState().then(
        (state) => {
          if (!live) return;
          const reading = read(state);
          setNow(reading);
          // Announced once per screen: a later reading (the road's facts arriving) keeps it.
          if (announced.current) return;
          const { before, seen } = hall.current;
          const fresh = before ? reading.done.filter((s) => !before.has(s.id)) : [];
          announced.current = true;
          setFinished(fresh);
          if (fresh.length) seen?.(new Set(fresh.map((s) => s.id)));
        },
        () => {},
      );
    });
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [loadState, read]);
  const next = () => {
    if (!here || !now) return null;
    const { answer } = now;
    const door = answer.now.kind === 'step' ? answer.now.step.door : answer.now.door;
    if (again && door === here.view) return null;
    const words = answer.now.kind === 'step' ? answer.now.step.invite : answer.now.line;
    return (
      <Button
        kind={gold ? 'plain' : 'main'}
        className="road-next__go"
        onClick={() => {
          if (door !== here.view || !onHere) return here.go(door);
          if (afresh()) return;
          onHere();
          here.again();
        }}
      >
        Next: {door === HALL_DOOR ? words : words.replace(/\.$/, '')}
      </Button>
    );
  };
  const onward = next();
  // Come into its place after a finger could be on its way: it pushes what is under it, so a tap
  // or click is held back for a moment (#1412). The keyboard’s focus doesn’t move.
  const arrived = !playing && !below && !!(finished?.length || onward);
  const shown = useRef(0);
  useLayoutEffect(() => {
    shown.current = performance.now();
  }, []);
  useLayoutEffect(() => {
    if (arrived && performance.now() - shown.current > DOUBLE_PRESS_MS)
      holdTaps(mark.current && endOf(mark.current));
  }, [arrived]);
  // The one box for a save that waits, after the result’s buttons (NotSaved.tsx, #1887).
  const saves = playing ? undefined : here?.saves;
  useLayoutEffect(() => {
    if (!saves) return;
    const release = claimSaves();
    return () => {
      release();
      // The next screen may have a box of its own where this result had none, so the button under
      // the finger differs: the second of a double tap presses nothing there.
      guardTap();
    };
  }, [saves]);
  const end = useBelow(mark, () => false);
  // A step played again finishes nothing and goes nowhere on the road.
  if (playing) return <PlayAgainButtons />;
  const text = here?.text ?? ((w: string) => w);
  const arrivals = [
    ...(finished ?? []).map((s) => (
      <div key={s.id} className="road-next__done">
        <p className="road-next__kicker">A step of your road</p>
        <p className="road-next__title">{s.title}</p>
        {s.beat && s.beat !== told && <p className="road-next__beat">{text(s.beat)}</p>}
      </div>
    )),
    <Fragment key="next">{onward}</Fragment>,
  ];
  // Each in its own place, so the screen's button stays the same one when the road arrives.
  return (
    <>
      {!below && arrivals}
      {again && (
        <Button
          onClick={() => {
            if (afresh()) return;
            onHere?.();
            here?.again();
          }}
        >
          {again}
        </Button>
      )}
      {below &&
        createPortal(
          <div className="road-late">
            {arrivals}
            {paidGoes && <ContractPaid />}
          </div>,
          below,
        )}
      {saves && end && createPortal(<NotSaved api={saves} result />, end)}
      {!paidGoes && <ContractPaid />}
      {/* Last: between two buttons it would take away the gap a `+` rule gives them. */}
      <span ref={mark} className="road-mark" hidden />
    </>
  );
}
