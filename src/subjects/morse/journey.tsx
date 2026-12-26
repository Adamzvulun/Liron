// What the tower's journey shows (core/road/Journey.tsx), from the saved state.
import type { JourneyData } from '../../core/road/Journey.tsx';
import type { Again, Replay } from '../../core/road/replay.ts';
import { localDay, type RoadStep } from '../../core/road/road.ts';
import { MORSE_CHARS } from './code.ts';
import { pictureOf } from './hall/rooms.ts';
import { KochLesson } from './lesson/Lesson.tsx';
import {
  parseProgress,
  skippedTrials,
  unlockedChars,
  type MorseProgress,
} from './lesson/progress.ts';
import { Trial } from './lesson/Trial.tsx';
import { atLevel } from './level.ts';
import { FarStation } from './qso/FarStation.tsx';
import { MORSE_ROAD, MORSE_ROAD_CHAPTERS, morseDone, morseRoad, morseSkipped } from './road.ts';
import { SendDrill } from './send/SendDrill.tsx';
import { WordDrill } from './words/WordDrill.tsx';

/** One run with a lamp's letters as they stood that day, at the speed of today. */
function lamp(p: MorseProgress, level: number) {
  const then = atLevel(p, 'koch', level);
  // Met, and no earlier run: straight to the run, with no warm-up and no count.
  const state = { ...then, met: unlockedChars(then), recent: [], lastRunAt: null };
  return { state, render: (api) => <KochLesson api={api} /> } satisfies Replay;
}

function replayOf(step: RoadStep, p: MorseProgress): Omit<Replay, 'place'> | null {
  const [kind, key = ''] = step.id.split(':');
  // M is the second letter: the first level there is.
  if (kind === 'first-sounds') return lamp(p, 1);
  if (kind === 'lamp')
    return lamp(
      p,
      MORSE_CHARS.findIndex((c) => c.char === key),
    );
  if (kind === 'trial')
    return {
      state: atLevel(p, 'trial', Number(key)),
      // A replay's end has no way to the hall of its own.
      render: (api) => <Trial api={api} onLeave={() => {}} />,
    };
  if (kind === 'lamp-signal')
    return { state: p, render: (api) => <SendDrill api={api} start="lamp" /> };
  if (kind === 'night-watch')
    return { state: p, render: (api) => <WordDrill api={api} start="watch" /> };
  if (kind === 'far-station') return { state: p, render: (api) => <FarStation api={api} /> };
  return null;
}

/** How a finished step is gone to again (core/road/replay.ts says how to give a Replay). */
export function morseAgain(step: RoadStep, p: MorseProgress): Again {
  if (step.kind === 'rank') return null;
  // A skipped trial isn't played: it is faced for real (`face` below).
  if (skippedTrials(p).some((c) => step.id === `trial:${c.number}`)) return null;
  const replay = replayOf(step, p);
  if (replay) return { ...replay, place: pictureOf(step.door) };
  // A lesson or trial with no Replay has no button: its room would count it again.
  return step.kind === 'lesson' || step.kind === 'trial' ? null : 'visit';
}

export function morseJourney(state: unknown): JourneyData {
  const p = parseProgress(state);
  return {
    answer: morseRoad(p, { today: localDay(), partner: 'ready', licensee: true, due: 0 }),
    steps: MORSE_ROAD,
    chapters: MORSE_ROAD_CHAPTERS,
    done: (step) => morseDone(step, p),
    again: (step) => morseAgain(step, p),
    skipped: (step) => morseSkipped(step, p),
    // Where a placed player was put: that lamp is today’s lesson, not yet played.
    unplayed: (step) =>
      p.unlocked === p.placed + 1 && step.id === `lamp:${MORSE_CHARS[p.placed]?.char}`,
    // One at a time and in order: the database counts a trial only after the one before it.
    face: (step) => (step.id === `trial:${skippedTrials(p)[0]?.number}` ? 'skipped' : undefined),
  };
}
