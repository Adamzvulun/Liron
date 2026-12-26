import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Cutout } from '../../../core/hall/Cutout.tsx';
import { HallFrame, type HallRoom } from '../../../core/hall/HallFrame.tsx';
import { spotStyle } from '../../../core/hall/layout.ts';
import type { HallStation } from '../../../core/hall/StationSign.tsx';
import type { SkillRating, SubjectApi } from '../../../core/subject.ts';
import { LESSONS, lettersUpTo } from '../letters.ts';
import {
  localDay,
  parseProgress,
  PASSES_NEEDED,
  songOpen,
  SONG_CHAPTER,
  skippedTrials,
  startOver,
  wordsOpen,
  type ArabicProgress,
} from '../progress.ts';
import { CHAPTER, questStatus, regularStatus } from '../questline.ts';
import { RankUp } from '../../../core/ranks/RankUp.tsx';
import { heldRanks, needLine } from '../../../core/ranks/ranks.ts';
import { ARABIC_RANKS, arabicStanding } from '../ranks.ts';
import { ArabicText } from '../ArabicText.tsx';
import { PHRASE_SETS } from '../phrases/sets.ts';
import { WORD_CHAPTERS } from '../core/coreWords.ts';
import { currentPair } from '../echo/pairs.ts';
import { HALL_DOOR, opensAt } from '../../../core/road/road.ts';
import { RoadLine } from '../../../core/road/RoadLine.tsx';
import { ARABIC_ROAD, arabicRoad, FINALE_CHAPTER } from '../road.ts';
import { useRoadFacts } from '../../../core/road/facts.ts';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { FINALE_STORY, finaleOpen } from '../finale/stranger.ts';
import { HOME, roomOf, type RoomId } from './rooms.ts';
import { arabicStory } from './storyId.ts';
import { StartOver } from '../../../core/hall/StartOver.tsx';
import { supabase } from '../../../core/auth/supabase.ts';
import './khan.css';

// Inside the Caravanserai (#1008, ADR 0070): two rooms in the halls' shared frame. The courtyard
// has the letters and the gate, where a chapter's trial and the finale hang, and a lamp by the
// road for each script lesson passed; the common room has the words and the talk, and the
// innkeeper's table, where a regular's trial waits.

export type CourtyardDoor =
  | 'lesson'
  | 'listen'
  | 'read'
  | 'write'
  | 'phrases'
  | 'words'
  | 'trial'
  | 'skipped'
  | 'regular'
  | 'echo'
  | 'chat'
  | 'song'
  | 'gate'
  | 'journey';

const icon = (paths: ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {paths}
  </svg>
);
const BOOK = icon(<path d="M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1v14" />);
const CUP = icon(
  <path d="M5 9h11v5a5.5 5.5 0 0 1-11 0zM16 10h1a2.5 2.5 0 0 1 0 5h-1M9 3v3M13 3v3" />,
);
const ICONS: Record<string, ReactNode> = {
  scribe: BOOK,
  slate: icon(<path d="m4 20 1-4L16 5l3 3L8 19zM14 7l3 3" />),
  fountain: icon(<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z" />),
  well: icon(<path d="M3 9c3-3 6 3 9 0s6 3 9 0M3 16c3-3 6 3 9 0s6 3 9 0" />),
  gate: icon(<path d="M5 21V10a7 7 0 0 1 14 0v11M12 3v18" />),
  coffee: CUP,
  storyteller: BOOK,
  innkeeper: icon(<path d="M4 5h16v11H10l-6 4z" />),
  singer: icon(
    <path d="M9 18V5l11-2v12M9 18a3 2.5 0 1 1-3-2.5A3 2.5 0 0 1 9 18m11-3a3 2.5 0 1 1-3-2.5 3 2.5 0 0 1 3 2.5" />,
  ),
  trial: icon(<path d="M5 21V3l13 4.5L5 12" />),
};

/** Has the player a song of their own at the singer’s corner? */
async function songsSaved(): Promise<boolean> {
  if (!supabase) return false;
  const mine = await supabase.from('songbook').select('video_id').limit(1);
  if (mine.error) throw mine.error;
  return (mine.data as unknown[]).length > 0;
}

/** Would going back shut the singer’s corner, were no song of theirs saved there? */
const shuts = (p: ArabicProgress) => songOpen(p) && !songOpen(startOver(p));

/** An Arabic run of text inside English. */
const Ar = ({ children }: { children: string }) => (
  <bdi lang="ar" dir="rtl" className="khan__ar">
    {children}
  </bdi>
);

export function Courtyard({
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
  onOpen: (door: CourtyardDoor) => void;
  /** The sign of the station just left. */
  from?: string;
  /** Comes with the hall, not before it, so it is placed once and never moves. */
  firstVisit?: ReactNode;
}) {
  const [progress, setProgress] = useState<ArabicProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const [ratings, setRatings] = useState<ReadonlyMap<string, SkillRating>>(new Map());
  const facts = useRoadFacts();
  const [startFailed, setStartFailed] = useState(false);
  /** Whether a song keeps the singer’s corner open on the way back; asked only if it matters. */
  const [song, setSong] = useState<boolean | 'asking' | 'unknown'>(false);
  const askingAgain = useRef(false);
  const inHall = useRef(true);
  useEffect(() => {
    let live = true;
    inHall.current = true;
    api.loadState().then(
      (s) => {
        if (!live) return;
        const p = parseProgress(s);
        setProgress(p);
        // Asked now, so the press saves at once: a door can’t wait for a save not yet sent.
        if (!shuts(p)) return;
        setSong('asking');
        songsSaved().then(
          (kept) => live && setSong(kept),
          (error: unknown) => {
            console.error(error);
            if (live) setSong('unknown');
          },
        );
      },
      () => live && setFailed(true),
    );
    // The ratings only add a line in the rank's panel (#180): without them it says none yet.
    api.skillRatings().then(
      (r) => live && setRatings(r),
      () => undefined,
    );
    return () => {
      live = false;
      inHall.current = false;
    };
  }, [api]);
  if (failed) return <FailedCard>The inn’s ledger couldn’t be read.</FailedCard>;
  if (!progress) return <p className="arabic__loading">Lighting the lamps…</p>;
  const here = arabicStanding(progress);
  const fresh = heldRanks(ARABIC_RANKS, here).filter((r) => !progress.ranks.includes(r.id));
  const take = async () => {
    const next = { ...progress, ranks: [...progress.ranks, ...fresh.map((r) => r.id)] };
    await api.saveSession({ state: next, events: fresh.map((r) => ({ kind: `rank-${r.id}` })) });
    setProgress(next);
  };

  const startAgain = async () => {
    if (askingAgain.current) return;
    setStartFailed(false);
    let kept = song === true;
    if (song === 'unknown') {
      askingAgain.current = true;
      try {
        kept = await songsSaved();
      } catch (error) {
        console.error(error);
        setStartFailed(true);
        return;
      } finally {
        askingAgain.current = false;
      }
      // Gone from the hall meanwhile: saved now, it would land on top of what they do there.
      if (!inHall.current) return;
    }
    const next = { ...startOver(progress), ...(kept && { songKept: true }) };
    setProgress(next);
    try {
      // On its way at once, so a door opened now waits for it.
      await api.saveState(next, { keep: false });
    } catch (error) {
      console.error(error);
      // It may have landed with only the answer lost, so the old state is written back.
      // Waited for, so it can't land on top of a second try.
      await api.saveState(progress).catch((e: unknown) => console.error(e));
      setProgress(progress);
      setStartFailed(true);
    }
  };

  const quest = questStatus(progress);
  const lesson = LESSONS[progress.lesson - 1];
  const echoPair = currentPair(progress);

  // The road (docs/game/the-road.md): where this player stands, and the one thing to do now,
  // with what the site knows: the deck (ADR 0050) and whether the regulars are in (#316).
  const way = arabicRoad(progress, { today: localDay(), ...facts, due: 0 });
  const nowDoor = way.now.kind === 'step' ? way.now.step.door : way.now.door;

  const sign = (
    id: string,
    title: string,
    note: ReactNode,
    door: CourtyardDoor | false,
  ): HallStation => ({
    id,
    title,
    note,
    icon: ICONS[id],
    next: HOME[nowDoor] === id,
    locked: !door,
    onOpen: () => door && onOpen(door),
  });

  // After the Painted Sign, the road goes on with the regulars at the innkeeper's table (#161).
  const road = wordsOpen(progress) ? regularStatus(progress) : undefined;
  const tableTrial = road?.trialReady ? road.regular : undefined;
  // The finale stays at the gate once played: it is the only way to play it again.
  const gate =
    !tableTrial && quest.trialReady
      ? sign('gate', quest.chapter.trial.name, 'Trial · Chapter 1 · at the gate', 'trial')
      : !tableTrial && finaleOpen(progress)
        ? sign(
            'gate',
            FINALE_STORY.title,
            `Finale · Chapter ${FINALE_CHAPTER} · at the gate`,
            'gate',
          )
        : undefined;

  const rooms: HallRoom[] = [
    {
      id: 'court',
      name: 'Courtyard',
      place: 'court',
      stations: [
        ...(gate ? [gate] : []),
        sign(
          'scribe',
          'The scribe’s table',
          progress.done ? (
            'Every letter learned · practice'
          ) : (
            <>
              Lesson {progress.lesson}
              {'\u00a0· '}
              <Ar>{lesson?.letters.map((l) => l.letter).join(' ') ?? ''}</Ar>
              {progress.streak > 0 && `\u00a0· ${progress.streak}/${PASSES_NEEDED}`}
            </>
          ),
          'lesson',
        ),
        sign('slate', 'The slate', 'Write the letters you know', 'write'),
        sign('fountain', 'The fountain', 'Listen: which letter?', 'listen'),
        sign(
          'well',
          'The echo well',
          `Hear the difference · ${echoPair ? echoPair.title : 'every pair'}`,
          'echo',
        ),
      ],
      laid: (
        <>
          {progress.done && <Cutout place="court" name="open" at="doorway" />}
          {/* Over the open gate, whose edge reaches two of them on a phone. */}
          {Array.from({ length: quest.lit }, (_, i) => (
            <Cutout key={i} place="court" name="milestone" at={`milestone${i + 1}`} />
          ))}
        </>
      ),
      children: (
        <p
          className={`hall-spot khan__count wood-board${gate ? ' is-under' : ''}`}
          style={spotStyle('court', gate ? 'gate' : 'doorway')}
        >
          {quest.lit} of {quest.chapter.lessons} milestones
        </p>
      ),
    },
    {
      id: 'common',
      name: 'Common room',
      place: 'common',
      stations: [
        ...(tableTrial
          ? [
              sign(
                'trial',
                tableTrial.trial.name,
                `Trial · Chapter ${tableTrial.number} · at the table`,
                'regular',
              ),
            ]
          : []),
        sign(
          'innkeeper',
          'The innkeeper’s table',
          !wordsOpen(progress)
            ? (opensAt(way, ARABIC_ROAD, 'words') ?? 'Words · pass the Painted Sign')
            : progress.words.done
              ? 'Words · keep them fresh'
              : `Words · ${WORD_CHAPTERS[progress.words.chapter - 1]?.title ?? ''}`,
          wordsOpen(progress) && 'words',
        ),
        sign(
          'singer',
          'The singer’s corner',
          songOpen(progress) ? 'Your songbook' : `Opens after chapter ${SONG_CHAPTER}`,
          songOpen(progress) && 'song',
        ),
        sign(
          'coffee',
          'Coffee corner',
          progress.phraseSet > PHRASE_SETS.length
            ? 'Phrases · keep them warm'
            : `Phrases · ${PHRASE_SETS[progress.phraseSet - 1]?.title ?? ''}`,
          'phrases',
        ),
        sign('storyteller', 'The storyteller', 'Read short words', 'read'),
      ],
    },
  ];

  const told = arabicStory(progress, way);
  const story = (heldStart: boolean) => (
    <>
      <p>Main questline · {way.questline}</p>
      {/* Opening late (held back, or its start was never visited), it comes first (#1009). */}
      {heldStart && told.line !== told.intro && (
        <blockquote className="khan__beat">
          <ArabicText text={told.intro} />
        </blockquote>
      )}
      <blockquote className="khan__beat">
        <ArabicText text={told.line} />
      </blockquote>
      <RoadLine answer={way} onOpen={(door) => onOpen(door as CourtyardDoor)} />
    </>
  );

  const known = lettersUpTo(progress.done ? LESSONS.length : progress.lesson - 1).length;
  const standing = (
    <>
      <p>House of the Crossing</p>
      <p className="khan__rank-ar">
        <Ar>{here.rank.arabic ?? ''}</Ar>
      </p>
      <p>
        {here.next && (
          <>
            Next: <strong>{here.next.name}</strong>
            {' · '}
          </>
        )}
        {/* Placed past the Painted Sign, the letters are all known: the Sign is what's left. */}
        {progress.guest || skippedTrials(progress).includes(CHAPTER.number)
          ? needLine(here)
          : `${known} / ${lettersUpTo(LESSONS.length).length} letters`}
      </p>
      <Ratings ratings={ratings} />
      {song !== 'asking' && (
        <StartOver
          placed={progress.placed}
          from="lesson 1"
          failed={startFailed}
          onStart={() => void startAgain()}
        />
      )}
    </>
  );

  return (
    <>
      {firstVisit}
      <HallFrame
        color="var(--guild-arabic-ink)"
        rooms={rooms}
        // A trial that waits opens its room, as in the Tower.
        room={
          room ?? (tableTrial ? 'common' : quest.trialReady ? 'court' : roomOf(nowDoor)) ?? 'court'
        }
        onRoom={(id) => onRoom(id as RoomId)}
        from={from}
        rank={{ name: here.rank.name, panel: standing }}
        next={{
          room: roomOf(nowDoor),
          icon: ICONS[HOME[nowDoor] ?? ''] ?? CUP,
          chapter: `Chapter ${told.number}: ${told.title}`,
          story,
          storyId: { subject: api.subjectId, id: told.id },
          line: <ArabicText text={way.now.kind === 'step' ? way.now.step.invite : way.now.line} />,
          onGo: nowDoor === HALL_DOOR ? undefined : () => onOpen(nowDoor as CourtyardDoor),
        }}
      />
      {fresh.length > 0 && (
        <RankUp guild="House of the Crossing" rank={here.rank} after={here} onTake={take} />
      )}
    </>
  );
}

/** The house's main skills, rated with the rank (#180, ADR 0024): what you do now, not what you've done. */
const RATED = [
  ['read', 'Read'],
  ['listen', 'Listen'],
] as const;

function Ratings({ ratings }: { ratings: ReadonlyMap<string, SkillRating> }) {
  // Before any rated session there's nothing to show: say when ratings come, not a row of dashes.
  if (RATED.every(([skill]) => !ratings.get(skill))) {
    return <p aria-label="Your skill ratings">Skill ratings appear after your first sessions.</p>;
  }
  return (
    <p aria-label="Your skill ratings">
      {RATED.map(([skill, label], i) => {
        const r = ratings.get(skill);
        return (
          <span key={skill}>
            {i > 0 && ' · '}
            {label} {r ? Math.round(r.rating).toLocaleString('en-US') : 'not yet'}
            {r?.provisional && <small title="Provisional: still settling">?</small>}
          </span>
        );
      })}
    </p>
  );
}
