import { describe, expect, it } from 'vitest';
import { applyTrial, parseProgress } from '../lesson/progress.ts';
import { CHAPTERS } from '../questline.ts';
import { MORSE_ROAD, morseSeed } from '../road.ts';
import { morseStoryId } from './storyId.ts';

/** Every story the hall tells along the whole road, in order, each once. */
const told = [
  ...new Set(
    Array.from({ length: MORSE_ROAD.length + 1 }, (_, n) =>
      morseStoryId(parseProgress(morseSeed(n))),
    ),
  ),
];

describe('the Signal Tower’s story (#1009)', () => {
  it('has one start and one end for each chapter', () => {
    expect(told.filter((id) => /:(intro|outro)$/.test(id ?? ''))).toEqual(
      CHAPTERS.flatMap((c) => [`${c.number}:intro`, `${c.number}:outro`]),
    );
  });

  it('goes straight to the next start when a trial is passed in play', () => {
    // The trial lights the next lamp at once (lesson/progress.ts): the end of chapters 1 to 4 is
    // told by the trial's own screen, and only a seeded account stands between the two.
    const chapter = CHAPTERS[0];
    if (!chapter) throw new Error('no chapter');
    const score = { played: chapter.trial.chars, accuracy: 1, byChar: new Map() };
    const { next } = applyTrial(
      parseProgress({ unlocked: 8 }),
      chapter,
      score as never,
      new Date(),
    );
    expect(morseStoryId(next)).toBe('2:intro');
  });

  it('is a part in between once the next lamp is lit', () => {
    expect(morseStoryId(parseProgress({ unlocked: 2 }))).toBe('1:intro');
    expect(morseStoryId(parseProgress({ unlocked: 3 }))).toBe('1:U');
    expect(morseStoryId(parseProgress({ unlocked: 9, trials: [1] }))).toBe('2:intro');
    expect(morseStoryId(parseProgress({ unlocked: 10, trials: [1] }))).toBe('2:T');
  });
});
