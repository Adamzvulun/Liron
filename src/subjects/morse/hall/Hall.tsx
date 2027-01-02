import type { CSSProperties } from 'react';
import { RankUp } from '../../../core/ranks/RankUp.tsx';
import { heldRanks, needLine } from '../../../core/ranks/ranks.ts';
import { MORSE_RANKS, morseStanding } from '../ranks.ts';
import { useEffect, useState, type ReactNode } from 'react';
import { HallFrame, type HallRoom } from '../../../core/hall/HallFrame.tsx';
import { Cutout } from '../../../core/hall/Cutout.tsx';
import type { HallStation } from '../../../core/hall/StationSign.tsx';
import type { SkillRating, SubjectApi } from '../../../core/subject.ts';
import {
  charWpmOf,
  speedOf,
  parseProgress,
  pendingTrial,
  startOver,
  unlockedChars,
  type MorseProgress,
} from '../lesson/progress.ts';
import { HALL_DOOR, inSentence, localDay, opensAt } from '../../../core/road/road.ts';
import { RoadLine } from '../../../core/road/RoadLine.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { MORSE_ROAD, morseRoad } from '../road.ts';
import { questStatus } from '../questline.ts';
import { wordsOpen } from '../words/drill.ts';
import { charLabel, MORSE_CHARS } from '../code.ts';
import { fewLine, missingChars } from '../pairs.tsx';
import pairsCards from '../../../core/pairs/floor.svg';
import { spotStyle } from '../../../core/hall/layout.ts';
import { lampOpen, lampPassed } from '../send/lampSignal.ts';
import { watchOpen, watchPassed } from '../words/nightWatch.ts';
import { farOpen, farPassed } from '../qso/farStation.ts';
import { onAirToday, radioDay } from '../qso/onAir.ts';
import { HOME, roomOf, type RoomId } from './rooms.ts';
import { SpeedDial } from './SpeedDial.tsx';
import { morseStory } from './storyId.ts';
import { StartOver } from '../../../core/hall/StartOver.tsx';
import { shownWpm } from '../send/decoder.ts';
import './hall.css';

// Inside the Signal Tower (#1005, ADR 0070): two rooms in the halls' shared frame. The ground
// floor has the lessons, Pairs, Instant Recognition and the trial's gate at the top of the stair, one
// lamp per letter of the chapter; the lamp room has the codebook, sending and the Radio Room.

export type HallDoor =
  | 'koch'
  | 'entrance'
  | 'recognition'
  | 'pairs'
  | 'trial'
  | 'skipped'
  | 'sending'
  | 'lamp'
  | 'words'
  | 'watch'
  | 'far'
  | 'radio'
  | 'wire'
  | 'beacon'
  | 'journey';

const icon = (paths: ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
  >
    {paths}
  </svg>
);
const ICONS = {
  lessons: icon(<path d="M5 12h.5M11 12h9" strokeWidth="4" />),
  instant: icon(<path d="M13 3 6 13h6l-1 8 7-11h-6z" />),
  pairs: icon(
    <path strokeLinejoin="round" d="M2.5 6h8v13h-8zM13.5 6h8v13h-8zM6.5 12.5h.01M17.5 11v3" />,
  ),
  gate: icon(<path d="M5 21V10a7 7 0 0 1 14 0v11M9.5 4v17M14.5 4v17M5 13h14" />),
  codebook: icon(<path d="M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1v14" />),
  sending: icon(<path d="M7 15a4 4 0 1 1 0-6 4 4 0 0 1 0 6Zm4-3h10m-3 0v4" />),
  radio: icon(<path d="M12 12v9M12 10h.01M8 14a6 6 0 0 1 0-8M16 6a6 6 0 0 1 0 8" />),
};

/**
 * The chapter's lamps up the stair, first at the bottom. A chapter of N letters takes the last N of
 * the picture's points; the ninth down is bare in the picture, so its dark lamp is laid there first.
 */
function Lamps({ letters, lit }: { letters: readonly string[]; lit: readonly string[] }) {
  return (
    <div
      className="tower__lamps"
      role="img"
      aria-label={`${lit.length} of ${letters.length} lamps lit`}
    >
      {letters.length === 9 && <Cutout place="ground" name="lamp-dark" at="lamp1" />}
      {letters.map(
        (c, i) =>
          lit.includes(c) && (
            <Cutout key={c} place="ground" name="lamp" at={`lamp${10 - letters.length + i}`} />
          ),
      )}
    </div>
  );
}

/** Four cards on the rug, where Pairs' sign hangs (#1913); sized at the picture's own scale. */
const PairsCards = () => (
  <span className="hall-cut">
    <img
      className="hall-spot"
      src={pairsCards}
      alt=""
      style={
        {
          ...spotStyle('ground', 'pairsCards'),
          '--cut': 200 / 1920,
          '--tcut': 140 / 780,
        } as CSSProperties
      }
    />
  </span>
);

export function Hall({
  api,
  room,
  onRoom,
  onOpen,
  from,
  firstVisit,
}: {
  api: SubjectApi;
  /** The room chosen since the player came in; null until there is one. */
  room: RoomId | null;
  onRoom: (room: RoomId) => void;
  onOpen: (door: HallDoor) => void;
  /** The sign of the station just left. */
  from?: string;
  /** Comes with the hall, not before it, so it is placed once and never moves. */
  firstVisit?: ReactNode;
}) {
  const [progress, setProgress] = useState<MorseProgress | null>(null);
  const [ratings, setRatings] = useState<ReadonlyMap<string, SkillRating>>(new Map());
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [startFailed, setStartFailed] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([api.loadState(), api.skillRatings()]).then(
      ([state, ratings]) => {
        if (!live) return;
        setProgress(parseProgress(state));
        setRatings(ratings);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api]);

  if (failed) {
    return <FailedCard>The tower’s records couldn’t be read.</FailedCard>;
  }
  if (!progress) return <p className="lesson__loading">Lighting the lamps…</p>;
  const here = morseStanding(progress);
  const fresh = heldRanks(MORSE_RANKS, here).filter((r) => !progress.ranks.includes(r.id));
  const take = async () => {
    const next = { ...progress, ranks: [...progress.ranks, ...fresh.map((r) => r.id)] };
    await api.saveSession({ state: next, events: fresh.map((r) => ({ kind: `rank-${r.id}` })) });
    setProgress(next);
  };
  const setSpeed = (override: number | null) => {
    const previous = progress.override;
    const next = { ...progress, override };
    setProgress(next);
    setSaveFailed(false);
    api.saveState(next).catch((error: unknown) => {
      console.error(error);
      setProgress((cur) => (cur ? { ...cur, override: previous } : cur)); // the dial snaps back
      setSaveFailed(true);
    });
  };

  const startAgain = () => {
    const { unlocked, placed, recent } = progress;
    const next = startOver(progress);
    setProgress(next);
    setStartFailed(false);
    api.saveState(next).catch(async (error: unknown) => {
      console.error(error);
      // A refused state is kept for the next door (subjectApi), so the old one is written back.
      // Waited for, so it can't land on top of a second try.
      await api.saveState(progress).catch((e: unknown) => console.error(e));
      setProgress((cur) => (cur ? { ...cur, unlocked, placed, recent } : cur));
      setStartFailed(true);
    });
  };

  const unlocked = unlockedChars(progress);
  const quest = questStatus(unlocked);
  const missing = missingChars(progress);
  const lessonNo = progress.unlocked - 1;
  const trial = pendingTrial(progress);
  const newest = unlocked[unlocked.length - 1];

  // The road (docs/game/the-road.md): where this player stands, and the one thing to do now.
  const road = morseRoad(progress, {
    today: localDay(),
    partner: 'ready',
    licensee: true,
    due: 0,
  });
  const nowDoor = road.now.kind === 'step' ? road.now.step.door : road.now.door;

  const sign = (
    id: keyof typeof ICONS,
    title: string,
    note: string,
    door: HallDoor | false,
  ): HallStation => ({
    id,
    title,
    note,
    icon: ICONS[id],
    next: HOME[nowDoor] === id,
    locked: !door,
    onOpen: () => door && onOpen(door),
  });
  /** A locked station says which step opens it, in the road's own count. */
  const locked = (door: HallDoor, otherwise: string) =>
    opensAt(road, MORSE_ROAD, door) ?? otherwise;

  const rooms: HallRoom[] = [
    {
      id: 'ground',
      name: 'Ground floor',
      place: 'ground',
      stations: [
        ...(trial
          ? [
              sign(
                'gate',
                `Face ${inSentence(trial.trial.name)}`,
                `Trial · Chapter ${trial.number} · open the gate`,
                'trial',
              ),
            ]
          : []),
        sign(
          'lessons',
          'Lessons',
          trial
            ? 'Practice your letters'
            : lessonNo === 1
              ? 'Lesson 1 · Hear K and M'
              : `Lesson ${lessonNo} · Add ${newest ? charLabel(newest) : ''}`,
          'koch',
        ),
        sign(
          'pairs',
          'Pairs',
          missing ? fewLine(missing) : 'Match letters to their sounds',
          !missing && 'pairs',
        ),
        sign(
          'instant',
          'Instant Recognition',
          progress.recognition.best
            ? `Your best: ${progress.recognition.best}`
            : 'Name the letter before the lamp fades',
          'recognition',
        ),
      ],
      laid: (
        <>
          {trial && <Cutout place="ground" name="open" at="gateway" />}
          {quest && <Lamps letters={quest.chapter.letters} lit={quest.lit} />}
          <PairsCards />
        </>
      ),
    },
    {
      id: 'lamp',
      name: 'Lamp room',
      place: 'lamp',
      stations: [
        sign(
          'codebook',
          'Codebook',
          !wordsOpen(progress)
            ? locked('words', 'Locked · pass the Gatekeeper')
            : watchOpen(progress, MORSE_CHARS.length) && !watchPassed(progress)
              ? 'Trial · The Night Watch'
              : progress.words.best
                ? `Your best: ${progress.words.best} of 10`
                : 'Copy whole words',
          wordsOpen(progress) && 'words',
        ),
        sign(
          'sending',
          'Sending',
          lampOpen(progress, MORSE_CHARS.length) && !lampPassed(progress)
            ? 'Trial · The Lamp Signal'
            : progress.sending.drills
              ? `Your fist: ${shownWpm(progress.sending.ditMs ?? 100)} wpm`
              : 'Key letters with the straight key',
          'sending',
        ),
        sign(
          'radio',
          'Radio Room',
          !farOpen(progress)
            ? locked('far', 'Locked · pass the Lamp Signal')
            : farPassed(progress)
              ? `On the air · ${onAirToday(progress.radio, radioDay()).length} calling`
              : 'Trial · The Far Station',
          farOpen(progress) && (farPassed(progress) ? 'radio' : 'far'),
        ),
      ],
      laid: (
        <>
          {farOpen(progress) && <Cutout place="lamp" name="open" at="doorway" />}
          {farPassed(progress) && <Cutout place="lamp" name="spark" at="spark" />}
          {quest && progress.trials.includes(quest.chapter.number) && (
            <Cutout place="lamp" name="light" at="light" />
          )}
        </>
      ),
    },
  ];

  const told = morseStory(progress, road);
  const story = (heldStart: boolean) => (
    <>
      <p>Main questline · {road.questline}</p>
      {/* At its start the chapter's opening comes before the first lamp's line (#1009). */}
      {(heldStart || told.id.endsWith(':intro')) && told.line !== told.intro && (
        <blockquote className="tower__beat">{told.intro}</blockquote>
      )}
      <blockquote className="tower__beat">{told.line}</blockquote>
      <RoadLine answer={road} onOpen={(door) => onOpen(door as HallDoor)} />
    </>
  );

  const standing = (
    <>
      <p>Guild of Signalers</p>
      {here.next && (
        <p>
          Next: <strong>{here.next.name}</strong>
        </p>
      )}
      <p>{needLine(here)}</p>
      <dl className="tower__stats">
        {(['receive', 'send'] as const).map((skill) => {
          const r = ratings.get(skill);
          return (
            <div key={skill}>
              <dt>{skill === 'receive' ? 'Receive' : 'Send'}</dt>
              <dd>
                {r ? Math.round(r.rating).toLocaleString('en-US') : <small>Not rated yet</small>}
                {r?.provisional && <small> provisional</small>}
              </dd>
            </div>
          );
        })}
        <div>
          <dt>Speed</dt>
          <dd>
            {speedOf(progress).effWpm} <small>wpm, letters at {charWpmOf(progress)}</small>
          </dd>
        </div>
      </dl>
      <SpeedDial progress={progress} onPick={setSpeed} />
      {saveFailed && (
        <p className="lesson__warning" role="alert">
          Your speed couldn’t be saved. Check your connection and try again.
        </p>
      )}
      <StartOver
        placed={progress.placed}
        from="K and M"
        failed={startFailed}
        onStart={startAgain}
      />
    </>
  );

  return (
    <>
      {firstVisit}
      <HallFrame
        color="var(--teal)"
        rooms={rooms}
        // A waiting trial stands downstairs, wherever the road points.
        room={room ?? (trial ? 'ground' : (roomOf(nowDoor) ?? 'ground'))}
        onRoom={(id) => onRoom(id as RoomId)}
        from={from}
        rank={{ name: here.rank.name, panel: standing }}
        next={{
          room: roomOf(nowDoor),
          icon: ICONS.lessons,
          chapter: `Chapter ${told.number}: ${told.title}`,
          story,
          storyId: { subject: api.subjectId, id: told.id },
          line: road.now.kind === 'step' ? road.now.step.invite : road.now.line,
          onGo: nowDoor === HALL_DOOR ? undefined : () => onOpen(nowDoor as HallDoor),
        }}
      />
      {fresh.length > 0 && (
        <RankUp guild="Guild of Signalers" rank={here.rank} after={here} onTake={take} />
      )}
    </>
  );
}
