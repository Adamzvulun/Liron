// The entrance test's search and the letters of its rounds (#1549).
import { describe, expect, it } from 'vitest';
import { MORSE_CHARS } from '../code.ts';
import { seededRandom } from './build.ts';
import { endOf, roundLetters, search } from './entrance.ts';
import { notBegun, parseProgress } from './progress.ts';

const KOCH = MORSE_CHARS.map((c) => c.char);

describe('the search', () => {
  it('asks about chapter 2 first', () => {
    expect(search([])).toEqual({ chapter: 2 });
  });

  it.each([
    [[true, true, true], [2, 4, 5], 41],
    [[true, true, false], [2, 4, 5], 32],
    [[true, false, true], [2, 4, 3], 24],
    [[true, false, false], [2, 4, 3], 16],
    [[false, true], [2, 1], 8],
    [[false, false], [2, 1], 0],
  ] as const)('%j asks about %j and knows %i', (passed, chapters, known) => {
    const asked = passed.map((_, i) => search(passed.slice(0, i)));
    expect(asked).toEqual(chapters.map((chapter) => ({ chapter })));
    expect(search(passed)).toEqual({ known });
  });
});

describe('a round’s letters', () => {
  it.each([1, 2, 3, 4, 5])(
    'chapter %i: 30, each of its own twice, mostly its own, the rest from before',
    (chapter) => {
      const own = KOCH.slice(endOf(chapter - 1), endOf(chapter));
      for (let seed = 1; seed <= 200; seed++) {
        const letters = roundLetters(chapter, seededRandom(seed));
        expect(letters).toHaveLength(30);
        expect(letters.filter((c) => !KOCH.slice(0, endOf(chapter)).includes(c))).toEqual([]);
        expect(own.filter((c) => letters.filter((l) => l === c).length < 2)).toEqual([]);
        const mine = letters.filter((c) => own.includes(c)).length;
        expect(mine).toBe(chapter === 1 ? 30 : 22);
      }
    },
  );
});

describe('what the end claims', () => {
  it('every letter of a chapter counted as known was played in a round that was passed', () => {
    const walk = (passed: boolean[], heard: Set<string>, random: () => number) => {
      const next = search(passed);
      if ('known' in next) {
        const missing = KOCH.slice(0, next.known).filter((c) => !heard.has(c));
        expect(missing, `passed ${passed.join()}`).toEqual([]);
        return;
      }
      const letters = roundLetters(next.chapter, random);
      walk([...passed, true], new Set([...heard, ...letters]), random);
      walk([...passed, false], heard, random);
    };
    for (let seed = 1; seed <= 50; seed++) walk([], new Set(), seededRandom(seed));
  });
});

describe('who is offered the test', () => {
  it('nothing saved, or two letters only met, is not begun', () => {
    expect(notBegun(parseProgress(null))).toBe(true);
    expect(notBegun(parseProgress({ met: ['K', 'M'], effWpm: 9 }))).toBe(true);
  });

  it.each([{ unlocked: 3 }, { placed: 8 }, { runs: 1 }, { trials: [1] }])('%j is begun', (s) => {
    expect(notBegun(parseProgress(s))).toBe(false);
  });
});
