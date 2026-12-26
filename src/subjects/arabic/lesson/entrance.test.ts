// The Arabic entrance test (#1551): its search, its rounds, how they are judged and who sees it.
import { describe, expect, it } from 'vitest';
import type { CoreWord } from '../core/coreWords.ts';
import { inHebrew, LESSONS, lettersOf } from '../letters.ts';
import { marksUpTo } from '../marks.ts';
import { notBegun, parseProgress } from '../progress.ts';
import type { Word } from '../words.ts';
import { earlierStarts, lettersRound, passes, reached, search, wordsRound } from './entrance.ts';
import { seeded } from './questions.ts';

const asked = (letters: boolean[], words: boolean[]) => {
  const rounds: string[] = [];
  const of = (part: 'letters' | 'words', all: boolean[]) =>
    all.forEach((_, i) => {
      const next =
        part === 'letters' ? search(all.slice(0, i), []) : search([true, true], all.slice(0, i));
      if ('part' in next) rounds.push(`${next.from}-${next.to}`);
    });
  of('letters', letters);
  of('words', words);
  return rounds;
};
const T = true;
const F = false;

describe('the search', () => {
  it.each([
    [[T, T], ['0-4', '4-8'], null],
    [[T, F, T], ['0-4', '4-8', '4-6'], 6],
    [[T, F, F], ['0-4', '4-8', '4-6'], 4],
    [[F, T, T], ['0-4', '0-2', '2-3'], 3],
    [[F, T, F], ['0-4', '0-2', '2-3'], 2],
    [[F, F, T], ['0-4', '0-2', '0-1'], 1],
    [[F, F, F], ['0-4', '0-2', '0-1'], 0],
  ] as const)('letters %j asks about %j and knows %s', (passed, rounds, known) => {
    expect(asked([...passed], [])).toEqual(rounds);
    expect(search(passed, [])).toEqual(
      known === null ? { part: 'words', from: 0, to: 10 } : { known },
    );
  });

  it.each([
    [[T, T, T], ['0-10', '10-40', '40-80'], 80],
    [[T, T, F], ['0-10', '10-40', '40-80'], 40],
    [[T, F, T], ['0-10', '10-40', '10-20'], 20],
    [[T, F, F], ['0-10', '10-40', '10-20'], 10],
    [[F, T, T], ['0-10', '0-3', '3-6'], 6],
    [[F, T, F], ['0-10', '0-3', '3-6'], 3],
    [[F, F, T], ['0-10', '0-3', '0-1'], 1],
    [[F, F, F], ['0-10', '0-3', '0-1'], 0],
  ] as const)('words %j asks about %j and knows %i chapters', (passed, rounds, chapters) => {
    expect(asked([], [...passed])).toEqual(rounds);
    expect(search([T, T], passed)).toEqual({ known: 8 + chapters });
  });

  it('“Start earlier” offers exactly the places the test can end at before theirs', () => {
    const ends = new Set<number>();
    const walk = (letters: boolean[], words: boolean[]) => {
      const next = search(letters, words);
      if ('known' in next) return void ends.add(next.known);
      for (const pass of [T, F])
        if (next.part === 'letters') walk([...letters, pass], words);
        else walk(letters, [...words, pass]);
    };
    walk([], []);
    // “Stop here” ends at word chapter 1 too.
    ends.add(8);
    const all = [...ends].sort((a, b) => a - b);
    for (const known of all)
      expect(earlierStarts(known)).toEqual(all.filter((n) => n > 0 && n < known));
  });
});

describe('a test cut short, by “Stop here” or a round with nothing to ask', () => {
  it.each([
    [[], [], 0],
    [[F], [], 0],
    [[T], [], 4],
    [[T, T], [], 8],
    [[T, T], [T], 18],
    [[T, T], [T, F], 18],
  ] as const)('after letters %j and words %j starts at %i', (letters, words, known) => {
    expect(reached(letters, words)).toBe(known);
  });
});

describe('judging a round', () => {
  it.each([
    ['letters', 7, 8, true],
    ['letters', 6, 8, false],
    ['letters', 4, 4, true],
    ['letters', 3, 4, false],
    ['letters', 0, 0, false],
    ['words', 9, 10, true],
    ['words', 8, 10, false],
    ['words', 6, 6, true],
    ['words', 5, 6, false],
  ] as const)('%s: %i right of %i answered passes: %s', (part, right, answered, pass) => {
    expect(passes(part, right, answered)).toBe(pass);
  });
});

/** Made-up words: 12 a lesson, starting with its own letters, using none taught later. */
const DECK: Word[] = LESSONS.flatMap((lesson) => {
  const single = (l: { letter: string }) => l.letter.length === 1;
  const own = lesson.letters.filter(single).filter((l) => l.letter !== 'ا');
  const taught = LESSONS.slice(0, lesson.order).flatMap((x) => x.letters.filter(single));
  const at = (list: typeof taught, i: number) => list[i % list.length]?.letter ?? '';
  return Array.from({ length: 12 }, (_, i) => {
    const arabic = at(own, i) + at(taught, Math.floor(i / own.length)) + at(taught, 2 * i + 1);
    const letters = lettersOf(arabic) ?? [];
    const id = `w:${lesson.order}:${i}`;
    return {
      id,
      arabic,
      letters,
      sound: id,
      meaning: id,
      audio: id,
      hebrew: inHebrew(letters),
      homograph: false,
    };
  });
});

describe('a letters round', () => {
  it.each([
    [0, 4],
    [4, 8],
    [0, 2],
    [4, 6],
    [2, 3],
    [0, 1],
  ])('after %i up to %i: 4 by ear and 4 read, spread, no word twice', (from, to) => {
    for (let seed = 1; seed <= 30; seed++) {
      const round = lettersRound(DECK, { from, to }, seeded(seed), 'sound');
      expect(round.map((q) => q.kind)).toEqual([
        ...Array<string>(4).fill('listen'),
        ...Array<string>(4).fill('read'),
      ]);
      expect(new Set(round.map((q) => q.word.id)).size).toBe(8);
      const lessons = round.map((q) => q.word.letters[0]?.lesson ?? 0);
      expect(lessons.filter((n) => n <= from || n > to)).toEqual([]);
      expect(new Set(lessons).size).toBe(to - from);
      for (const [i, q] of round.entries()) {
        const lesson = from + 1 + (i % (to - from));
        // Its own lesson’s letters and marks, and checked by us: never aloud, no recordings.
        expect(q.word.letters.every((l) => l.lesson <= lesson)).toBe(true);
        if (q.kind !== 'read') continue;
        expect(q.script).toBe('he');
        expect(q.marks.every((m) => marksUpTo(lesson).includes(m))).toBe(true);
      }
      // A round never loses more than half to recordings, so none is ever asked again.
      expect(round.filter((q) => q.kind === 'listen').length).toBeLessThanOrEqual(4);
    }
  });
});

describe('a deck too thin for a late round', () => {
  it('still asks no one to choose between recordings', () => {
    const early = DECK.filter((w) => w.letters.every((l) => l.lesson <= 4));
    for (let seed = 1; seed <= 30; seed++) {
      const round = lettersRound(early, { from: 4, to: 6 }, seeded(seed), 'sound');
      const read = round.filter((q) => q.kind === 'read');
      expect(read.length).toBeGreaterThan(0);
      expect(read.map((q) => q.script)).toEqual(read.map(() => 'he'));
    }
  });
});

/** 12 words in each of 80 chapters. */
const CHAPTERS: CoreWord[][] = Array.from({ length: 80 }, (_, c) =>
  Array.from({ length: 12 }, (_, i) => ({
    deck: `${c + 1}:${i}`,
    itemId: `${c + 1}:${i}`,
    chapter: c + 1,
    arabic: `a${c}-${i}`,
    latin: '',
    hebrew: '',
    meaning: `m${c}-${i}`,
    audio: `s${c}-${i}`,
  })),
);

describe('a words round', () => {
  it.each([
    [0, 10],
    [10, 40],
    [40, 80],
    [0, 3],
    [10, 20],
    [3, 6],
    [0, 1],
  ])('after chapter %i up to %i: 10 words, evenly, the kinds in turn', (from, to) => {
    for (let seed = 1; seed <= 30; seed++) {
      const round = wordsRound(CHAPTERS, { from, to }, seeded(seed));
      expect(round.map((q) => q.kind)).toEqual(
        [...'lrclrclrcl'].map((k) => ({ l: 'listen', r: 'read', c: 'recall' })[k]),
      );
      expect(new Set(round.map((q) => q.word.deck)).size).toBe(10);
      const at = round.map((q) => q.word.chapter);
      expect(at.filter((n) => n <= from || n > to)).toEqual([]);
      const span = Math.min(10, to - from);
      expect(new Set(at).size).toBe(span);
      const counts = [...new Set(at)].map((n) => at.filter((x) => x === n).length);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    }
  });
});

describe('who is offered the test', () => {
  it.each([
    null,
    { knownChoices: 'latin' },
    { chat: { hebrew: true } },
    { wasPlaced: true, songKept: true },
  ])('%j is not begun', (state) => {
    expect(notBegun(parseProgress(state))).toBe(true);
  });

  it.each([
    { placed: 3 },
    { lesson: 2 },
    { streak: 1 },
    { done: true },
    { sessions: 1 },
    { guest: true },
    { phraseSet: 2 },
    { finale: true },
    { spelled: 1 },
    { met: ['letter:alef'] },
    { phrasesMet: ['pcav:1'] },
    { written: ['letter:alef'] },
    { ranks: ['guest'] },
    { only: { listen: 1, read: 0 } },
    { only: { listen: 0, read: 1 } },
    { words: { chapter: 2 } },
    { words: { streak: 1 } },
    { words: { done: true } },
    { words: { sessions: 1 } },
    { words: { met: ['x'] } },
    { words: { cards: ['x'] } },
    { words: { trials: [2] } },
    { echo: { heard: ['x'] } },
    { echo: { streak: 1 } },
    { echo: { rounds: 1 } },
    { echo: { shadowed: 1 } },
    { chat: { chats: 1 } },
    { chat: { best: 1 } },
    { chat: { told: { 2: ['x'] } } },
    { chat: { met: { 2: 1 } } },
    { chat: { tips: [{ id: 'tip:1', said: 'a', better: 'b', why: 'c' }] } },
  ])('%j is begun', (state) => {
    expect(notBegun(parseProgress(state))).toBe(false);
  });
});
