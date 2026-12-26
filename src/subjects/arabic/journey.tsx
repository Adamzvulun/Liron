// What the caravanserai's journey shows (core/road/Journey.tsx), from the saved state.
import type { RoadFacts } from '../../core/road/facts.ts';
import type { JourneyData } from '../../core/road/Journey.tsx';
import type { Again } from '../../core/road/replay.ts';
import { localDay, type RoadStep } from '../../core/road/road.ts';
import { parseProgress } from './progress.ts';
import { ARABIC_ROAD, ARABIC_ROAD_CHAPTERS, arabicDone, arabicRoad } from './road.ts';

/** How a finished step is gone to again (core/road/replay.ts says how to give a Replay). */
export function arabicAgain(step: RoadStep): Again {
  // Letters lessons, word chapters, trials, phrase sets and sound pairs count where they are: they
  // are only ever played again through the guard, so they have no button until #1533 gives them
  // their Replay. Shadowing is at the echo well too, but is no sound pair.
  const counts =
    step.kind === 'lesson' ||
    step.kind === 'trial' ||
    step.door === 'phrases' ||
    (step.door === 'echo' && step.id !== 'in-hassans-voice');
  return step.kind === 'rank' || counts ? null : 'visit';
}

export const arabicJourney =
  (facts: RoadFacts) =>
  (state: unknown): JourneyData => {
    const p = parseProgress(state);
    return {
      answer: arabicRoad(p, { today: localDay(), ...facts, due: 0 }),
      steps: ARABIC_ROAD,
      chapters: ARABIC_ROAD_CHAPTERS,
      done: (step) => arabicDone(step, p),
      again: arabicAgain,
    };
  };
