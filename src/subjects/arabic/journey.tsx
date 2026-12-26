// What the caravanserai's journey shows (core/road/Journey.tsx), from the saved state.
import type { RoadFacts } from '../../core/road/facts.ts';
import type { JourneyData } from '../../core/road/Journey.tsx';
import type { Again, Replay } from '../../core/road/replay.ts';
import { localDay, type RoadStep } from '../../core/road/road.ts';
import { WordLessons } from './core/WordLessons.tsx';
import { EchoWell } from './echo/EchoWell.tsx';
import { pictureOf } from './hall/rooms.ts';
import { ScriptLesson } from './lesson/ScriptLesson.tsx';
import { Trial } from './lesson/Trial.tsx';
import { LESSONS } from './letters.ts';
import { atLevel } from './level.ts';
import { marksOfLesson } from './marks.ts';
import { CoffeeCorner } from './phrases/CoffeeCorner.tsx';
import { parseProgress, skippedTrials, type ArabicProgress } from './progress.ts';
import { REGULARS } from './questline.ts';
import {
  ARABIC_CHECKS,
  ARABIC_ROAD,
  ARABIC_ROAD_CHAPTERS,
  arabicDone,
  arabicRoad,
  arabicSkipped,
} from './road.ts';

/** The lesson that plays a finished step again, and the progress it is played with. */
function replayOf(step: RoadStep, p: ArabicProgress): Omit<Replay, 'place'> | null {
  const [kind, key] = step.id.split(':');
  if (step.id === 'a-few-letters' || kind === 'lesson') {
    const n = kind === 'lesson' ? Number(key) : 1;
    const at = atLevel(p, 'lesson', n);
    // Its cards count as met, or an old save would open at “Meet”.
    const cards = [...(LESSONS[n - 1]?.letters ?? []), ...marksOfLesson(n)].map((c) => c.id);
    return {
      state: { ...at, met: [...new Set([...at.met, ...cards])] },
      render: (api) => <ScriptLesson api={api} />,
    };
  }
  // The Painted Sign; the other trials are the regulars'.
  if (step.id === 'trial:1') return { state: p, render: (api) => <Trial api={api} /> };
  const regular = REGULARS.find((r) => r.number === Number(key));
  if (regular && kind === 'pass')
    return {
      state: atLevel(p, 'words', regular.wordChapter),
      render: (api) => <WordLessons api={api} />,
    };
  if (regular && kind === 'trial')
    return {
      state: atLevel(p, 'regular', regular.wordChapter),
      render: (api) => <WordLessons api={api} trial />,
    };
  const { set, pair } = ARABIC_CHECKS[step.id] ?? {};
  if (set) return { state: { ...p, phraseSet: set }, render: (api) => <CoffeeCorner api={api} /> };
  if (pair) return { state: atLevel(p, 'echo', pair), render: (api) => <EchoWell api={api} /> };
  return null;
}

/** How a finished step is gone to again (core/road/replay.ts says how to give a Replay). */
export function arabicAgain(step: RoadStep, p: ArabicProgress): Again {
  if (step.kind === 'rank') return null;
  // A skipped trial isn't played: it is faced for real (`face` below).
  if (skippedTrials(p).some((n) => step.id === `trial:${n}`)) return null;
  const replay = replayOf(step, p);
  if (replay) return { ...replay, place: pictureOf(step.door) };
  // A lesson or trial with no Replay has no button: its room would count it again.
  return step.kind === 'lesson' || step.kind === 'trial' ? null : 'visit';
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
      again: (step) => arabicAgain(step, p),
      skipped: (step) => arabicSkipped(step, p),
      // One at a time and in order: the database counts a trial only after the one before it.
      face: (step) => (step.id === `trial:${skippedTrials(p)[0]}` ? 'skipped' : undefined),
    };
  };
