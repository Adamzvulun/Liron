import { cardFor } from './guide.ts';
import { Newest } from '../../core/ui/NotSaved.tsx';
import { FirstVisit } from '../../core/guide/FirstVisit.tsx';
import { Fragment, useCallback, useMemo, useState, useEffect } from 'react';
import type { SubjectApi } from '../../core/subject.ts';
import { StepBack } from '../../core/city/PlaceScreen.tsx';
import { Hall, type HallDoor } from './hall/Hall.tsx';
import { DOOR_NAMES, HOME, pictureOf, roomOf } from './hall/rooms.ts';
import { Journey } from '../../core/road/Journey.tsx';
import { KeeperStep } from '../../core/road/KeeperStep.tsx';
import { openMorse } from './open.tsx';
import { morseJourney } from './journey.tsx';
import { useStation } from '../../core/station.ts';
import { dropBackStep } from '../../core/ui/backStep.ts';
import { LeaveRound } from '../../core/ui/LeaveRound.tsx';
import { staysInRound } from '../../core/ui/leaveRound.ts';
import { StationPicture } from '../../core/places/StationPicture.tsx';
import { KochLesson } from './lesson/Lesson.tsx';
import { Entrance } from './lesson/Entrance.tsx';
import { Recognition } from './recognition/Recognition.tsx';
import { MorsePairs } from './MorsePairs.tsx';
import { Trial } from './lesson/Trial.tsx';
import { FarStation } from './qso/FarStation.tsx';
import { RadioRoom } from './qso/RadioRoom.tsx';
import { SendDrill } from './send/SendDrill.tsx';
import { WordDrill } from './words/WordDrill.tsx';
import { Wire } from './wire/Wire.tsx';
import { FortyWinters } from './qso/FortyWinters.tsx';
import { RoadGuide } from '../../core/road/NextStep.tsx';
import { localDay } from '../../core/road/road.ts';
import type { RoadReading } from '../../core/road/roadHere.ts';
import { parseProgress } from './lesson/progress.ts';
import { supabase } from '../../core/auth/supabase.ts';
import { RetryBoundary } from '../../core/ui/FailedCard.tsx';
import { adminFor, doorApi, parseLevel } from './level.ts';
import { MORSE_ROAD, morseDone, morseRoad } from './road.ts';
import './hall/hall.css';

/** Where a saved state stands on the road, for the "Next" button after a session. */
function readRoad(state: unknown): RoadReading {
  const p = parseProgress(state);
  return {
    answer: morseRoad(p, { today: localDay(), partner: 'ready', licensee: true, due: 0 }),
    done: MORSE_ROAD.filter((step) => morseDone(step, p)),
  };
}

const DOORS: readonly HallDoor[] = [
  'koch',
  'entrance',
  'recognition',
  'pairs',
  'trial',
  'skipped',
  'sending',
  'lamp',
  'words',
  'watch',
  'far',
  'radio',
  'wire',
  'beacon',
  'journey',
];

/**
 * Inside the Signal Tower: the hall (#33) with the questline and the doors, and behind them the
 * Koch lessons (#31), Instant Recognition (#32), Pairs (#1913), the trials (#34), sending (#35–#37) and the
 * Codebook's words (#154), and the rank trials: the Lamp Signal (#175), the Night Watch (#179) and
 * the Far Station (#178), and the Radio Room on the air (E16). Opening a door with ?open=koch, ?open=recognition, ?open=trial,
 * ?open=sending, ?open=lamp, ?open=words, ?open=watch, ?open=far, ?open=radio or
 * ?open=skipped (the first trial a placed player was put past, #1548) or ?open=entrance (the
 * entrance test, #1549) or ?open=pairs in the address goes straight
 * there (for tests), and ?open=journey to the road’s own screen. For an admin, &level=<n> adds the lesson (koch, recognition) or chapter (trial, words)
 * to view; anyone else's is ignored. The finale, Forty Winters (task 4.2), opens with ?open=beacon.
 */
function Tower({ api }: { api: SubjectApi }) {
  const [opening] = useState(() =>
    typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('open'),
  );
  // ?open=rush (a challenge taken on in the Arena, task 3.4) opens the Codebook into a rush.
  const [opened] = useState<'hall' | HallDoor>(() => {
    // A reload on a skipped trial stays on it: back in the journey, a trial is not a visit.
    if (typeof window !== 'undefined' && window.history.state?.station === 'skipped')
      return 'skipped';
    return opening === 'rush' ? 'words' : (DOORS.find((d) => d === opening) ?? 'hall');
  });
  const { view, show, visit, over, room, setRoom, left } = useStation(opened, DOORS, roomOf);
  // Counts doors opened from a result screen, so the same door opens afresh.
  const [round, setRound] = useState(0);
  // The admin check runs once, and only when a level is asked for; the doors wait for it.
  const [asked] = useState(() =>
    typeof location === 'undefined' ? undefined : parseLevel(location.search, opening),
  );
  const [admin] = useState(() => adminFor(supabase, asked));
  const levelApi = useMemo(
    () => doorApi(api, opening, view, asked, admin),
    [api, asked, admin, opening, view],
  );
  const loadState = useCallback(() => api.peek(), [api]);
  // Each door opened loads afresh.
  useEffect(() => api.catchUp(), [api, view, round]);
  const go = useCallback(
    (door: string) => {
      show(DOORS.find((d) => d === door) ?? 'hall');
      setRound((n) => n + 1);
    },
    [show],
  );
  const toHall = useCallback(() => show('hall'), [show]);
  const back = useCallback(() => window.history.back(), []);
  const stepBack = useCallback(() => {
    if (!staysInRound()) dropBackStep(over ? back : toHall);
  }, [over, back, toHall]);
  const card = cardFor(view);
  const firstVisit = (
    <>
      <Newest api={api} />
      {card && <FirstVisit key={card.id} {...card} />}
    </>
  );
  if (view === 'hall')
    return (
      <RetryBoundary>
        <Hall
          api={api}
          room={room}
          onRoom={setRoom}
          onOpen={show}
          from={left === 'journey' ? left : HOME[left]}
          firstVisit={firstVisit}
        />
      </RetryBoundary>
    );
  if (view === 'journey')
    return (
      <RetryBoundary>
        <Journey
          api={api}
          read={morseJourney}
          hall="Tower hall"
          place={pictureOf(view)}
          onBack={toHall}
          onOpen={go}
          onVisit={(door) => visit(DOORS.find((d) => d === door) ?? 'journey')}
          loading="Lighting the lamps…"
          failed="The tower’s records couldn’t be read."
        />
      </RetryBoundary>
    );
  return (
    <>
      {firstVisit}
      <StationPicture place={pictureOf(view)} />
      <StepBack to={over ? 'Your journey' : 'Tower hall'} onBack={stepBack} />
      <LeaveRound />
      {/* The road is inside, so it is read again too; a first-visit card is not. */}
      <RetryBoundary key={view}>
        <RoadGuide
          view={view}
          names={DOOR_NAMES satisfies Record<Exclude<HallDoor, 'journey'>, string>}
          visiting={over}
          stale={api.behind}
          saves={api}
          loadState={loadState}
          read={readRoad}
          go={go}
        >
          <Fragment key={round}>
            {view === 'koch' && <KochLesson api={levelApi} onTest={() => go('entrance')} />}
            {view === 'entrance' && <Entrance api={api} onLeave={() => dropBackStep(toHall)} />}
            {view === 'recognition' && <Recognition api={levelApi} />}
            {view === 'pairs' && <MorsePairs api={api} />}
            {view === 'sending' && <SendDrill api={api} onWire={() => go('wire')} />}
            {view === 'lamp' && <SendDrill api={api} start="lamp" />}
            {view === 'wire' && <Wire api={api} />}
            {view === 'words' && (
              <WordDrill
                api={levelApi}
                start={opening === 'rush' && round === 0 ? 'rush' : undefined}
              />
            )}
            {view === 'watch' && <WordDrill api={api} start="watch" />}
            {view === 'far' && <FarStation api={api} onRoom={() => show('radio')} />}
            {view === 'radio' && <RadioRoom api={api} onFar={() => show('far')} />}
            {view === 'beacon' && <FortyWinters api={api} onRoom={() => go('radio')} />}
            {view === 'trial' && <Trial api={levelApi} onLeave={toHall} />}
            {view === 'skipped' && (
              <Trial api={api} skipped onLeave={over ? back : () => show('journey')} />
            )}
          </Fragment>
        </RoadGuide>
      </RetryBoundary>
    </>
  );
}

const STEPS = { id: 'morse', openStep: async () => openMorse };
export function TowerHall({ api }: { api: SubjectApi }) {
  return (
    <KeeperStep subject={STEPS} api={api}>
      <Tower api={api} />
    </KeeperStep>
  );
}
