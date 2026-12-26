// What the keeper's Open draws for each step of the tower (#1554, core/road/Opened.tsx): the
// room of the step's door, as the hall draws it, for an account standing at that step.
import type { Replay } from '../../core/road/replay.ts';
import type { OpenStep } from '../../core/subject.ts';
import { MORSE_CHARS } from './code.ts';
import { pictureOf } from './hall/rooms.ts';
import { KochLesson } from './lesson/Lesson.tsx';
import { Trial } from './lesson/Trial.tsx';
import { atLevel } from './level.ts';
import { FarStation } from './qso/FarStation.tsx';
import { FortyWinters } from './qso/FortyWinters.tsx';
import { RadioRoom } from './qso/RadioRoom.tsx';
import { Recognition } from './recognition/Recognition.tsx';
import { MORSE_ROAD, morseSeed } from './road.ts';
import { SendDrill } from './send/SendDrill.tsx';
import { WordDrill } from './words/WordDrill.tsx';
import './hall/hall.css';

const ROOMS: Record<string, Replay['render']> = {
  koch: (api) => <KochLesson api={api} />,
  recognition: (api) => <Recognition api={api} />,
  // A replay's end has no way to the hall of its own.
  trial: (api) => <Trial api={api} onLeave={() => {}} />,
  sending: (api) => <SendDrill api={api} />,
  lamp: (api) => <SendDrill api={api} start="lamp" />,
  words: (api) => <WordDrill api={api} />,
  watch: (api) => <WordDrill api={api} start="watch" />,
  far: (api) => <FarStation api={api} />,
  radio: (api) => <RadioRoom api={api} />,
  beacon: (api) => <FortyWinters api={api} />,
};

/**
 * The account standing at step `i`. A lamp's step is played in the lesson before its letter is lit,
 * so which lesson is taken from Play again: the one that teaches that letter.
 */
function standing(id: string, i: number): object {
  const [kind, key] = id.split(':');
  const state = morseSeed(i) as object;
  return kind === 'lamp'
    ? atLevel(
        state,
        'koch',
        MORSE_CHARS.findIndex((c) => c.char === key),
      )
    : state;
}

export const openMorse: OpenStep = (stepId) => {
  const i = MORSE_ROAD.findIndex((s) => s.id === stepId);
  const step = MORSE_ROAD[i];
  const render = step && ROOMS[step.door];
  if (!step || !render) return null;
  const where = `chapter ${step.chapter}, ${step.title}`;
  return { state: standing(stepId, i), place: pictureOf(step.door), where, render };
};
