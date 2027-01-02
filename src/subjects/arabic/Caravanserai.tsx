import { cardFor } from './guide.ts';
import { Newest } from '../../core/ui/NotSaved.tsx';
import { FirstVisit } from '../../core/guide/FirstVisit.tsx';
import { Fragment, useCallback, useMemo, useState, type ReactNode, useEffect } from 'react';
import type { SubjectApi } from '../../core/subject.ts';
import { StepBack } from '../../core/city/PlaceScreen.tsx';
import { Courtyard, type CourtyardDoor } from './hall/Courtyard.tsx';
import { DOOR_NAMES, HOME, pictureOf, roomOf } from './hall/rooms.ts';
import { Journey } from '../../core/road/Journey.tsx';
import { KeeperStep } from '../../core/road/KeeperStep.tsx';
import { openArabic } from './open.tsx';
import { arabicJourney } from './journey.tsx';
import { useStation } from '../../core/station.ts';
import { dropBackStep } from '../../core/ui/backStep.ts';
import { LeaveRound } from '../../core/ui/LeaveRound.tsx';
import { staysInRound } from '../../core/ui/leaveRound.ts';
import { StationPicture } from '../../core/places/StationPicture.tsx';
import { ScriptLesson } from './lesson/ScriptLesson.tsx';
import { Trial } from './lesson/Trial.tsx';
import { Entrance } from './lesson/Entrance.tsx';
import { SkippedTrial } from './lesson/SkippedTrial.tsx';
import { Slate } from './write/Slate.tsx';
import { CoffeeCorner } from './phrases/CoffeeCorner.tsx';
import { WordLessons } from './core/WordLessons.tsx';
import { EchoWell } from './echo/EchoWell.tsx';
import { InnChat } from './chat/InnChat.tsx';
import { SingersCorner } from './song/SingersCorner.tsx';
import { Dice } from '../../core/dice/Dice.tsx';
import { StrangerAtTheGate } from './finale/StrangerAtTheGate.tsx';
import { RoadGuide } from '../../core/road/NextStep.tsx';
import type { RoadReading } from '../../core/road/roadHere.ts';
import { ArabicText } from './ArabicText.tsx';
import { useNoDoubleTap } from './doubleTap.ts';
import { localDay, parseProgress } from './progress.ts';
import { adminFor, doorApi, parseLevel } from './level.ts';
import { supabase } from '../../core/auth/supabase.ts';
import { ARABIC_ROAD, arabicDone, arabicRoad } from './road.ts';
import { useRoadFacts, type RoadFacts } from '../../core/road/facts.ts';
import { RetryBoundary } from '../../core/ui/FailedCard.tsx';
import './arabic.css';

/** Where a saved state stands on the road, for the "Next" button after a session. */
const roadReader =
  (facts: RoadFacts) =>
  (state: unknown): RoadReading => {
    const p = parseProgress(state);
    return {
      answer: arabicRoad(p, { today: localDay(), ...facts, due: 0 }),
      done: ARABIC_ROAD.filter((step) => arabicDone(step, p)),
    };
  };

const beat = (words: string): ReactNode => <ArabicText text={words} />;

type View = 'hall' | CourtyardDoor;
const DOORS: readonly CourtyardDoor[] = [
  'lesson',
  'entrance',
  'listen',
  'read',
  'write',
  'phrases',
  'words',
  'trial',
  'skipped',
  'regular',
  'echo',
  'chat',
  'song',
  'gate',
  'dice',
  'journey',
];
const VIEWS: readonly View[] = ['hall', ...DOORS];

/**
 * Inside the Caravanserai: the hall's two rooms (#1008), and behind its stations the script
 * lesson, the fountain's listening, the storyteller's reading (#38–#41) and the Painted Sign
 * (#43), the slate's writing (#41), the coffee corner's phrases (#45) and the innkeeper's word
 * lessons (#160) with the regulars' trials (#161) and chats (E17). ?open=lesson (or listen, read, write, phrases,
 * words, trial, entrance (#1551), regular, echo, chat, gate, or skipped: the first trial a placed player was put
 * past) in the address goes straight there (for tests). For an
 * admin, &level=<n> adds the lesson, word chapter, regular's chapter or echo pair to open at;
 * anyone else's is ignored.
 */
function Court({ api }: { api: SubjectApi }) {
  useNoDoubleTap();
  const [opening] = useState(() =>
    typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('open'),
  );
  const [opened] = useState<View>(() => {
    // A reload on a skipped trial stays on it: back in the journey, a trial is not a visit.
    if (typeof window !== 'undefined' && window.history.state?.station === 'skipped')
      return 'skipped';
    return VIEWS.find((v) => v === opening) ?? 'hall';
  });
  const { view, show, visit, over, room, setRoom, left } = useStation(opened, DOORS, roomOf);
  // The admin check runs once, and only when a level is asked for; the doors wait for it.
  const [asked] = useState(() =>
    typeof location === 'undefined' ? undefined : parseLevel(location.search, opening),
  );
  const [admin] = useState(() => adminFor(supabase, asked));
  const levelApi = useMemo(
    () => doorApi(api, opening, view, asked, admin),
    [api, asked, admin, opening, view],
  );
  // Counts doors opened from a result screen, so the same door opens afresh.
  const [round, setRound] = useState(0);
  const loadState = useCallback(() => api.peek(), [api]);
  // Each door opened loads afresh.
  useEffect(() => api.catchUp(), [api, view, round]);
  const go = useCallback(
    (door: string) => {
      show(VIEWS.find((v) => v === door) ?? 'hall');
      setRound((n) => n + 1);
    },
    [show],
  );
  const facts = useRoadFacts();
  const readRoad = useMemo(() => roadReader(facts), [facts]);
  const journey = useMemo(() => arabicJourney(facts), [facts]);
  /** The step last visited from the journey. */
  const [visited, setVisited] = useState('');
  const toHall = useCallback(() => show('hall'), [show]);
  const back = useCallback(() => window.history.back(), []);
  // The entry a card holds open (“Start earlier”) goes first: one history step at a time.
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
        <Courtyard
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
          read={journey}
          hall="Caravanserai"
          place={pictureOf(view)}
          onBack={toHall}
          onOpen={go}
          onVisit={(door, step) => {
            setVisited(step);
            visit(DOORS.find((d) => d === door) ?? 'journey');
          }}
          loading="Lighting the lamps…"
          failed="The inn’s ledger couldn’t be read."
          text={beat}
        />
      </RetryBoundary>
    );
  // No road step leads to the dice, and its way back is just “Back”.
  if (view === 'dice')
    return (
      <>
        <StationPicture place={pictureOf(view)} />
        <StepBack to="Back" onBack={stepBack} />
        <RetryBoundary>
          <Dice home={api.subjectId} onLesson={() => go('lesson')} onBack={stepBack} />
        </RetryBoundary>
      </>
    );
  return (
    <>
      {firstVisit}
      <StationPicture place={pictureOf(view)} />
      <StepBack to={over ? 'Your journey' : 'Caravanserai'} onBack={stepBack} />
      <LeaveRound />
      {/* The road is inside, so it is read again too; a first-visit card is not. */}
      <RetryBoundary key={view}>
        <RoadGuide
          view={view}
          names={DOOR_NAMES satisfies Record<Exclude<CourtyardDoor, 'journey'>, string>}
          visiting={over}
          stale={api.behind}
          loadState={loadState}
          read={readRoad}
          go={go}
          text={beat}
        >
          <Fragment key={round}>
            {view === 'trial' ? (
              <Trial api={api} />
            ) : view === 'entrance' ? (
              <Entrance api={api} onLeave={toHall} />
            ) : view === 'skipped' ? (
              <SkippedTrial api={api} onLeave={over ? back : () => show('journey')} />
            ) : view === 'write' ? (
              <Slate api={api} />
            ) : view === 'phrases' ? (
              <CoffeeCorner api={api} />
            ) : view === 'echo' ? (
              <EchoWell api={levelApi} shadowFirst={over && visited === 'in-hassans-voice'} />
            ) : view === 'chat' ? (
              <InnChat api={api} />
            ) : view === 'song' ? (
              <SingersCorner api={api} />
            ) : view === 'gate' ? (
              <StrangerAtTheGate api={api} onTable={() => go('chat')} />
            ) : view === 'words' || view === 'regular' ? (
              <WordLessons
                key={view}
                api={levelApi}
                trial={view === 'regular'}
                onChat={() => show('chat')}
              />
            ) : (
              <ScriptLesson
                key={view}
                api={levelApi}
                only={view === 'listen' || view === 'read' ? view : undefined}
                onTest={view === 'lesson' ? () => go('entrance') : undefined}
              />
            )}
          </Fragment>
        </RoadGuide>
      </RetryBoundary>
    </>
  );
}

const STEPS = { id: 'arabic', openStep: async () => openArabic };
export function Caravanserai({ api }: { api: SubjectApi }) {
  return (
    <KeeperStep subject={STEPS} api={api}>
      <Court api={api} />
    </KeeperStep>
  );
}
