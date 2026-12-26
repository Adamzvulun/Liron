// What the tower's journey shows (core/road/Journey.tsx), from the saved state.
import type { JourneyData } from '../../core/road/Journey.tsx';
import type { Again } from '../../core/road/replay.ts';
import { localDay, type RoadStep } from '../../core/road/road.ts';
import { parseProgress } from './lesson/progress.ts';
import { MORSE_ROAD, MORSE_ROAD_CHAPTERS, morseDone, morseRoad } from './road.ts';

/** How a finished step is gone to again (core/road/replay.ts says how to give a Replay). */
export function morseAgain(step: RoadStep): Again {
  // A lamp, The First Two Sounds and every trial count where they are: they are only ever played
  // again through the guard, so they have no button until #1534 gives them their Replay.
  if (step.kind === 'rank' || step.kind === 'lesson' || step.kind === 'trial') return null;
  return 'visit';
}

export function morseJourney(state: unknown): JourneyData {
  const p = parseProgress(state);
  return {
    answer: morseRoad(p, { today: localDay(), partner: 'ready', licensee: true, due: 0 }),
    steps: MORSE_ROAD,
    chapters: MORSE_ROAD_CHAPTERS,
    done: (step) => morseDone(step, p),
    again: morseAgain,
  };
}
