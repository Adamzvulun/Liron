import { describe, expect, it } from 'vitest';
import type { Replay } from '../../core/road/replay.ts';
import { replayLine } from '../../core/road/replay.ts';
import { MORSE_CHARS } from './code.ts';
import { morseAgain } from './journey.tsx';
import {
  isWarmup,
  parseProgress,
  pendingTrial,
  speedOf,
  unlockedChars,
  toMeet,
} from './lesson/progress.ts';
import { CHAPTERS } from './questline.ts';
import { MORSE_ROAD, morseSeed } from './road.ts';

// A player at the end of the road who plays at 22 wpm, with runs behind them.
const p = parseProgress({
  ...(morseSeed(MORSE_ROAD.length) as object),
  charWpm: 22,
  rungs: [22],
  recent: [1],
  lastRunAt: '2020-01-01T00:00:00Z',
});
const again = (id: string) => {
  const step = MORSE_ROAD.find((s) => s.id === id);
  if (!step) throw new Error(`no step ${id}`);
  return morseAgain(step, p);
};
const stateOf = (id: string) => parseProgress((again(id) as Replay).state);

describe('which finished steps the journey opens again (#1532, #1534)', () => {
  it('rooms that repeat say visit; lessons and trials play again; a rank never', () => {
    const without = MORSE_ROAD.filter((s) => morseAgain(s, p) === null);
    expect(without.map((s) => s.kind).filter((k) => k !== 'rank')).toEqual([]);
    for (const step of MORSE_ROAD.filter((s) => s.kind === 'lesson' || s.kind === 'trial'))
      expect(morseAgain(step, p), step.id).toHaveProperty('render');
    for (const id of ['warm-key', 'lamp-fades', 'logbook-words', 'first-on-air', 'forty-winters'])
      expect(again(id), id).toBe('visit');
  });

  it('each lamp has the letters of that day, its own the newest, at today’s speed', () => {
    for (const step of MORSE_ROAD.filter((s) => s.id.startsWith('lamp:'))) {
      const s = stateOf(step.id);
      expect(unlockedChars(s).at(-1), step.id).toBe(step.id.slice('lamp:'.length));
      expect(toMeet(s), step.id).toEqual([]);
      expect(isWarmup(s, new Date()), step.id).toBe(false);
      expect(s.recent).toEqual([]);
      expect(speedOf(s)).toEqual(speedOf(p));
    }
    expect(unlockedChars(stateOf('first-sounds'))).toEqual(['K', 'M']);
  });

  it('each trial is pending again, with its chapter’s letters', () => {
    let end = 0;
    for (const chapter of CHAPTERS) {
      end += chapter.letters.length;
      const s = stateOf(`trial:${chapter.number}`);
      expect(pendingTrial(s)?.number).toBe(chapter.number);
      expect(unlockedChars(s)).toEqual(MORSE_CHARS.slice(0, end).map((c) => c.char));
    }
  });

  it('the rank trials open on the progress as it is', () => {
    for (const id of ['lamp-signal', 'night-watch', 'far-station'])
      expect((again(id) as Replay).state, id).toBe(p);
  });

  it('a replay’s line turns at 90%', () => {
    expect(replayLine('letters', 0.9)).toBe('Sharp. Those letters are settling in.');
    expect(replayLine('letters', 0.89)).toBe('Good practice. The letters you missed are below.');
    expect(replayLine('words', 0)).toBe('Good practice. What you missed is below.');
    expect(replayLine('contact', 1)).toBe('Sharp. That contact went well.');
  });
});
