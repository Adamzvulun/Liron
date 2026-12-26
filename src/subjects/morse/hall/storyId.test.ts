import { describe, expect, it } from 'vitest';
import { questWords } from '../../../core/messages/lastPlace.ts';
import { applyTrial, parseProgress } from '../lesson/progress.ts';
import { CHAPTERS } from '../questline.ts';
import { MORSE_ROAD, MORSE_ROAD_CHAPTERS, morseRoad, morseSeed } from '../road.ts';
import { morseStory, morseStoryId } from './storyId.ts';

/** Every story the hall tells along the whole road, in order, each once. */
const told = [
  ...new Set(
    Array.from({ length: MORSE_ROAD.length + 1 }, (_, n) =>
      morseStoryId(parseProgress(morseSeed(n))),
    ),
  ),
];

describe('the Signal Tower’s story (#1009)', () => {
  it('has one start for each of the ten chapters, and an end where the road stays', () => {
    expect(told.filter((id) => id?.endsWith(':intro'))).toEqual(
      MORSE_ROAD_CHAPTERS.map((c) => `${c.number}:intro`),
    );
    // Chapter 5's rank comes after its trial, and the finished road keeps its last end. An
    // earlier chapter's last words are the trial's own screen (Trial.tsx).
    expect(told.filter((id) => id?.endsWith(':outro'))).toEqual(['5:outro', '10:outro']);
  });

  it('is of the chapter the journey says, at every step of the road (#1578)', () => {
    const ctx = { today: '2026-12-26', partner: 'ready', licensee: true, due: 0 } as const;
    const apart = Array.from({ length: MORSE_ROAD.length + 1 }, (_, n) => {
      const state = morseSeed(n);
      const journey = morseRoad(state, ctx).position?.chapter.number ?? MORSE_ROAD_CHAPTERS.length;
      const bar = Number(morseStoryId(parseProgress(state))?.split(':')[0]);
      return bar === journey ? [] : [`step ${n + 1}: bar ${bar}, journey ${journey}`];
    }).flat();
    expect(apart).toEqual([]);
  });

  it('has words to tell at every step, the finished road too', () => {
    for (let n = 0; n <= MORSE_ROAD.length; n++)
      expect(morseStory(parseProgress(morseSeed(n))).line, `step ${n + 1}`).not.toBe('');
    expect(morseStory(parseProgress(morseSeed(MORSE_ROAD.length))).line).toBe(
      MORSE_ROAD.at(-1)?.beat,
    );
  });

  it('a message names no other chapter than the hall’s bar (#1555)', () => {
    const ctx = { today: '2026-12-26', partner: 'ready', licensee: true, due: 0 } as const;
    const apart = Array.from({ length: MORSE_ROAD.length + 1 }, (_, n) => {
      const state = morseSeed(n);
      const road = morseRoad(state, ctx);
      const door = road.now.kind === 'step' ? road.now.step.door : '';
      const named = /^chapter (\d+)/.exec(questWords(road, door, 'Codebook'))?.[1];
      const bar = morseStoryId(parseProgress(state))?.split(':')[0];
      // No chapter is no disagreement: the walked road names none.
      return !named || bar === named ? [] : [`step ${n + 1}: bar ${bar}, message ${named}`];
    }).flat();
    expect(apart).toEqual([]);
  });

  it('keeps a player who skipped a station in that step’s chapter', () => {
    // Trials 1 to 4 passed, the earlier stations never visited: chapter 1, its trial behind them.
    expect(morseStoryId(parseProgress({ unlocked: 34, trials: [1, 2, 3, 4] }))).toBe('1:outro');
  });

  it('goes straight to the next start when a trial is passed in play', () => {
    // The trial lights the next lamp at once (lesson/progress.ts): the end of chapters 1 to 4 is
    // told by the trial's own screen, and only a seeded account stands between the two.
    const chapter = CHAPTERS[0];
    if (!chapter) throw new Error('no chapter');
    const score = { played: chapter.trial.chars, accuracy: 1, byChar: new Map() };
    const { next } = applyTrial(
      // Every step before the trial walked.
      parseProgress(morseSeed(9)),
      chapter,
      score as never,
      new Date(),
    );
    expect(morseStoryId(next)).toBe('2:intro');
  });

  it('is a part in between once the next lamp is lit', () => {
    expect(morseStoryId(parseProgress({ unlocked: 2 }))).toBe('1:intro');
    expect(morseStoryId(parseProgress({ unlocked: 3 }))).toBe('1:U');
    const second = parseProgress(morseSeed(11));
    expect(morseStoryId({ ...second, unlocked: 9 })).toBe('2:intro');
    expect(morseStoryId({ ...second, unlocked: 10 })).toBe('2:T');
  });
});
