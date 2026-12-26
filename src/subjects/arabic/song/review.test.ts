import { describe, expect, it } from 'vitest';
import type { ReviewStatus } from '../../../core/subject.ts';
import {
  makeBlanks,
  parseSongItem,
  pickDue,
  songGrade,
  songItemId,
  songScore,
  songXp,
  sungBack,
  type Tries,
} from './review.ts';

// Made-up lines: no real lyrics live in git.
const SONG = ['بيت كبير جدا', 'قمر وشمس', 'نجمة بعيدة'];
const rand = () => 0.3;
const at = (days: number): ReviewStatus => ({
  due: new Date(Date.UTC(2027, 0, 10 + days)),
  phase: 'review',
  reps: 4,
  lapses: 0,
});

describe('song card ids', () => {
  it('round-trips, and refuses anything else', () => {
    expect(parseSongItem(songItemId('abcdefghijk', 12))).toEqual({
      video: 'abcdefghijk',
      line: 12,
    });
    for (const bad of [
      'song:short:1',
      'spell:abcdefghijk:1',
      'song:abcdefghijk:x',
      'song:abcdefghijk:1:2',
    ])
      expect(parseSongItem(bad)).toBeNull();
  });
});

describe('makeBlanks', () => {
  it('hides one word with 4 choices, the answer among them and no word twice', () => {
    const [b, ...rest] = makeBlanks(SONG[0] as string, SONG, 0, rand) ?? [];
    expect(rest).toEqual([]);
    expect(b?.choices).toHaveLength(4);
    expect(new Set(b?.choices).size).toBe(4);
    expect(b?.choices).toContain(b?.answer);
    expect(SONG[0]?.split(' ')[b?.at ?? -1]).toBe(b?.answer);
  });

  it('hides two words once the card is known', () => {
    const blanks = makeBlanks(SONG[0] as string, SONG, 3, rand) ?? [];
    expect(blanks).toHaveLength(2);
    expect(blanks[0]?.at).toBeLessThan(blanks[1]?.at ?? 0);
  });

  it('never hides a doubted word, and skips the line when only doubted ones are left', () => {
    // 'بيت كبير جدا': only the second word is sure.
    for (const r of [0.1, 0.5, 0.9]) {
      const blanks = makeBlanks(SONG[0] as string, SONG, 3, () => r, [0, 2]) ?? [];
      expect(blanks.map((b) => b.at)).toEqual([1]);
    }
    expect(makeBlanks(SONG[0] as string, SONG, 0, rand, [0, 1, 2])).toBeNull();
  });

  it('skips a song with too few different words', () => {
    expect(makeBlanks('بيت كبير', ['بيت كبير'], 0, rand)).toBeNull();
    expect(makeBlanks('و', SONG, 0, rand)).toBeNull(); // no word of 2 letters
  });
});

describe('grading', () => {
  it('takes the worst blank: first try Good, second Hard, otherwise Again', () => {
    expect(songGrade([1])).toBe('good');
    expect(songGrade([1, 2])).toBe('hard');
    expect(songGrade([2, null])).toBe('again');
    expect(songGrade([2, 1])).toBe('hard'); // the worst, not the last
    expect(songScore([1, null])).toBe(0.5);
  });
});

describe('pickDue', () => {
  it('takes new and due cards, most overdue first, new last, and leaves the rest', () => {
    const status = new Map([
      ['a', at(-1)],
      ['b', at(-5)],
      ['c', at(5)],
    ]);
    expect(pickDue(['a', 'b', 'c', 'd', 'e'], status, new Date(Date.UTC(2027, 0, 10)))).toEqual([
      'b',
      'a',
      'd',
      'e',
    ]);
    // Due this very moment counts, and order doesn't hang on the order kept.
    expect(pickDue(['c', 'd', 'a', 'b'], status, status.get('c')?.due as Date)).toEqual([
      'b',
      'a',
      'c',
      'd',
    ]);
  });
});

describe('Sing it back’s XP, with combos (#570)', () => {
  // R: right first time, S: on the second try, M: missed.
  const cards = (run: string): Tries[][] =>
    [...run].map((c) => [c === 'R' ? 1 : c === 'S' ? 2 : null]);

  it('counts a card only when every blank was right, on either try', () => {
    expect([[1], [2], [1, 2], [null], [1, null]].map((t) => sungBack(t as Tries[]))).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it.each([
    ['an empty round', '', 0],
    ['4 a card, on either try', 'RSM', 8],
    ['the combo at five', 'RSRSR', 22],
    ['a miss breaks the run', 'RRRRMRRRR', 32],
    ['at most three combos', 'R'.repeat(25), 106],
  ])('%s', (_, run, xp) => {
    expect(songXp(cards(run))).toBe(xp);
  });
});
