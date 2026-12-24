import { cardFor } from './guide.ts';
import { FirstVisit } from '../../core/guide/FirstVisit.tsx';
import { Fragment, useCallback, useMemo, useState, type ReactNode } from 'react';
import type { SubjectApi } from '../../core/subject.ts';
import { HallBackdrop } from '../../core/city/HallBackdrop.tsx';
import { StepBack } from '../../core/city/PlaceScreen.tsx';
import { Courtyard, type CourtyardDoor } from './hall/Courtyard.tsx';
import { HOME, roomOf, type RoomId } from './hall/rooms.ts';
import { KHAN_STAGE, wholeCourtyard } from './hall/paintKhan.ts';
import { INN_TABLE_STAGE, paintInnTable } from './hall/paintInnTable.ts';
import { ScriptLesson } from './lesson/ScriptLesson.tsx';
import { Trial } from './lesson/Trial.tsx';
import { Slate } from './write/Slate.tsx';
import { CoffeeCorner } from './phrases/CoffeeCorner.tsx';
import { WordLessons } from './core/WordLessons.tsx';
import { EchoWell } from './echo/EchoWell.tsx';
import { InnChat } from './chat/InnChat.tsx';
import { SingersCorner } from './song/SingersCorner.tsx';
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
const VIEWS: readonly View[] = [
  'hall',
  'lesson',
  'listen',
  'read',
  'write',
  'phrases',
  'words',
  'trial',
  'regular',
  'echo',
  'chat',
  'song',
  'gate',
];

/**
 * Inside the Caravanserai: the hall's two rooms (#1008), and behind its stations the script
 * lesson, the fountain's listening, the storyteller's reading (#38–#41) and the Painted Sign
 * (#43), the slate's writing (#41), the coffee corner's phrases (#45) and the innkeeper's word
 * lessons (#160) with the regulars' trials (#161) and chats (E17). ?open=lesson (or listen, read, write, phrases,
 * words, trial, regular, echo, chat, gate) in the address goes straight there (for tests). For an
 * admin, &level=<n> adds the lesson, word chapter, regular's chapter or echo pair to open at;
 * anyone else's is ignored.
 */
export function Caravanserai({ api }: { api: SubjectApi }) {
  useNoDoubleTap();
  const [opening] = useState(() =>
    typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('open'),
  );
  const [view, setView] = useState<View>(() => VIEWS.find((v) => v === opening) ?? 'hall');
  // Kept here, above the hall, so the way back from a station is to its own room.
  const [room, setRoom] = useState<RoomId | null>(() => roomOf(view) ?? null);
  const show = useCallback((door: View) => {
    setView(door);
    setRoom((was) => roomOf(door) ?? was);
  }, []);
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
  const loadState = useCallback(() => api.loadState(), [api]);
  const go = useCallback(
    (door: string) => {
      show(VIEWS.find((v) => v === door) ?? 'hall');
      setRound((n) => n + 1);
    },
    [show],
  );
  const facts = useRoadFacts();
  const readRoad = useMemo(() => roadReader(facts), [facts]);
  const toHall = useCallback(() => setView('hall'), []);
  // The station last open: its sign takes the focus on the way back.
  const [left, setLeft] = useState(view);
  if (view !== 'hall' && view !== left) setLeft(view);
  const card = cardFor(view);
  const firstVisit = card && <FirstVisit key={card.id} {...card} />;
  if (view === 'hall')
    return (
      <Courtyard
        api={api}
        room={room}
        onRoom={setRoom}
        onOpen={show}
        from={HOME[left]}
        firstVisit={firstVisit}
      />
    );
  return (
    <RoadGuide view={view} loadState={loadState} read={readRoad} go={go} text={beat}>
      {firstVisit}
      {/* The word lessons and the regulars' trials sit at the innkeeper's table (roadmap A6). */}
      {view === 'words' ||
      view === 'regular' ||
      view === 'chat' ||
      view === 'song' ||
      view === 'gate' ? (
        <HallBackdrop id="inn" {...INN_TABLE_STAGE} paint={paintInnTable} />
      ) : (
        <HallBackdrop id="khan" {...KHAN_STAGE} paint={wholeCourtyard} />
      )}
      <StepBack to="Caravanserai" onBack={toHall} />
      <Fragment key={round}>
        {view === 'trial' ? (
          <Trial api={api} />
        ) : view === 'write' ? (
          <Slate api={api} />
        ) : view === 'phrases' ? (
          <CoffeeCorner api={api} />
        ) : view === 'echo' ? (
          <EchoWell api={levelApi} />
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
          />
        )}
      </Fragment>
    </RoadGuide>
  );
}
