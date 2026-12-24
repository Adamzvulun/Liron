import { describe, expect, it } from 'vitest';
import { parseProgress } from '../progress.ts';
import { ARABIC_ROAD, ARABIC_ROAD_CHAPTERS, arabicSeed, FINALE_CHAPTER } from '../road.ts';
import { arabicStoryId } from './storyId.ts';

/** Every story the hall tells along the whole road, in order, each once. */
const told = [
  ...new Set(
    Array.from({ length: ARABIC_ROAD.length + 1 }, (_, n) =>
      arabicStoryId(parseProgress(arabicSeed(n))),
    ),
  ),
];

describe('the Caravanserai’s story (#1009)', () => {
  it('has one start for each chapter until the finale takes the gate, then its start and end', () => {
    // The last rank opens the finale, and its story stands over the regulars still to come.
    const rank = ARABIC_ROAD.find((step) => step.id === 'rank-storyteller')?.chapter ?? 0;
    const chapters = ARABIC_ROAD_CHAPTERS.map((c) => c.number).filter((n) => n <= rank + 1);
    expect(told.filter((id) => id.endsWith(':intro'))).toEqual(
      [...chapters, FINALE_CHAPTER].map((n) => `${n}:intro`),
    );
    // An earlier chapter's last words are the trial's own screen (Trial.tsx, WordLessons.tsx).
    expect(told.filter((id) => id.endsWith(':outro'))).toEqual([`${FINALE_CHAPTER}:outro`]);
  });

  it('keeps an end where the hall stays on the chapter: the last regular’s', () => {
    const last = ARABIC_ROAD_CHAPTERS.map((c) => c.number).filter((n) => n !== FINALE_CHAPTER);
    const n = last.at(-1) ?? 0;
    expect(
      arabicStoryId(
        parseProgress({ guest: true, words: { done: true, chapter: 999, trials: last } }),
      ),
    ).toBe(`${n}:outro`);
  });
});
