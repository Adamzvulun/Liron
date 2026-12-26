// What the keeper's Open draws for each step of the caravanserai (#1554, core/road/Opened.tsx):
// the room of the step's door, as the hall draws it, for an account standing at that step.
import type { Replay } from '../../core/road/replay.ts';
import { waitLine, type RoadStep } from '../../core/road/road.ts';
import type { OpenStep } from '../../core/subject.ts';
import { InnChat } from './chat/InnChat.tsx';
import { WordLessons } from './core/WordLessons.tsx';
import { NoDoubleTap } from './doubleTap.ts';
import { EchoWell } from './echo/EchoWell.tsx';
import { StrangerAtTheGate } from './finale/StrangerAtTheGate.tsx';
import { pictureOf } from './hall/rooms.ts';
import { LESSONS } from './letters.ts';
import { ScriptLesson } from './lesson/ScriptLesson.tsx';
import { Trial } from './lesson/Trial.tsx';
import { atLevel } from './level.ts';
import { CoffeeCorner } from './phrases/CoffeeCorner.tsx';
import { localDay, parseProgress, type ArabicProgress } from './progress.ts';
import { ARABIC_CHECKS, ARABIC_ROAD, arabicRules, arabicSeed } from './road.ts';
import { Slate } from './write/Slate.tsx';
import './arabic.css';

const ROOMS: Record<string, (step: RoadStep) => Replay['render']> = {
  lesson: () => (api) => <ScriptLesson api={api} />,
  listen: () => (api) => <ScriptLesson api={api} only="listen" />,
  read: () => (api) => <ScriptLesson api={api} only="read" />,
  write: () => (api) => <Slate api={api} />,
  phrases: () => (api) => <CoffeeCorner api={api} />,
  echo: (step) => (api) => <EchoWell api={api} shadowFirst={step.id === 'in-hassans-voice'} />,
  trial: () => (api) => <Trial api={api} />,
  words: () => (api) => <WordLessons api={api} />,
  regular: () => (api) => <WordLessons api={api} trial />,
  chat: () => (api) => <InnChat api={api} />,
  gate: () => (api) => <StrangerAtTheGate api={api} />,
};

/** The progress of an account standing at step `i`, on the set or pair that step is about. */
function standing(step: RoadStep, i: number): ArabicProgress {
  const p = parseProgress(arabicSeed(i));
  // The seed marks a lesson's letters met as the one before is passed; a player meets them here.
  if (step.door === 'lesson') {
    const own = LESSONS[p.lesson - 1]?.letters.map((l) => l.id) ?? [];
    return { ...p, met: p.met.filter((id) => !own.includes(id)) };
  }
  const { set, pair } = ARABIC_CHECKS[step.id] ?? {};
  if (set) return { ...p, phraseSet: set };
  return pair ? atLevel(p, 'echo', pair) : p;
}

export const openArabic: OpenStep = (stepId, facts) => {
  const i = ARABIC_ROAD.findIndex((s) => s.id === stepId);
  const step = ARABIC_ROAD[i];
  const room = step && ROOMS[step.door];
  if (!step || !room) return null;
  const state = standing(step, i);
  const why = arabicRules.waiting(step, state, { ...facts, today: localDay(), due: 0 });
  // A later day or a day's allowance is no fact about the account.
  if (why === 'deck' || why === 'off') return waitLine(why, step.title);
  const render = room(step);
  return {
    state,
    place: pictureOf(step.door),
    where: `chapter ${step.chapter}, ${step.title}`,
    render: (api) => <NoDoubleTap>{render(api)}</NoDoubleTap>,
  };
};
