// The Arabic entrance test (#1551): what each round asks about, its questions, how it is judged
// and where a player may start. Pure; the screen is Entrance.tsx.

import { shuffle, wordQuestions, type CoreWord, type WordQuestion } from '../core/coreWords.ts';
import { LESSON_COUNT } from '../letters.ts';
import type { Word } from '../words.ts';
import { listenQuestions, readQuestions, type KnownChoices, type Question } from './questions.ts';

export const ROUND_SIZE = { letters: 8, words: 10 };
export type Part = keyof typeof ROUND_SIZE;

/** The lessons, or word chapters, a round asks about: after `from`, up to `to`. */
export interface Range {
  from: number;
  to: number;
}

// By the part's passes and fails so far: the next round's lessons or chapters.
const ROUNDS: Record<Part, Record<string, [number, number]>> = {
  letters: { '': [0, 4], T: [4, 8], F: [0, 2], TF: [4, 6], FT: [2, 3], FF: [0, 1] },
  words: {
    '': [0, 10],
    T: [10, 40],
    F: [0, 3],
    TT: [40, 80],
    TF: [10, 20],
    FT: [3, 6],
    FF: [0, 1],
  },
};

/** The next round of one part, or how far it got: the furthest a passed round went. */
function searchPart(part: Part, passed: readonly boolean[]): Range | { known: number } {
  let known = 0;
  let key = '';
  for (const pass of passed) {
    if (pass) known = ROUNDS[part][key]?.[1] ?? known;
    key += pass ? 'T' : 'F';
  }
  const next = ROUNDS[part][key];
  return next ? { from: next[0], to: next[1] } : { known };
}

/**
 * The letters first, and the words only for someone who passed them all. `known` counts the
 * letter lessons first, then the word chapters, as `place` takes it.
 */
export function search(
  letters: readonly boolean[],
  words: readonly boolean[],
): (Range & { part: Part }) | { known: number } {
  const first = searchPart('letters', letters);
  if (!('known' in first)) return { part: 'letters', ...first };
  if (first.known < LESSON_COUNT) return first;
  const then = searchPart('words', words);
  return 'known' in then ? { known: LESSON_COUNT + then.known } : { part: 'words', ...then };
}

/**
 * Where a test cut short ends, by “Stop here” or a round with nothing to ask: what was passed, with
 * every round still to come counted as not.
 */
export function reached(letters: readonly boolean[], words: readonly boolean[]): number {
  const next = search([...letters, false, false, false], [...words, false, false, false]);
  return 'known' in next ? next.known : 0;
}

/**
 * 7 of 8 letters and 9 of 10 words pass, judged on what was answered (a recording that couldn’t
 * play is skipped). At most half of a round needs a recording, so none is ever asked again.
 */
export const passes = (part: Part, right: number, answered: number) =>
  answered > 0 && right * ROUND_SIZE[part] >= (ROUND_SIZE[part] - 1) * answered;

/** Every `known` the test can end at, below the highest. */
const ENDS = [
  1,
  2,
  3,
  4,
  6,
  ...[0, 1, 3, 6, 10, 20, 40].map((chapters) => LESSON_COUNT + chapters),
];
/** Where a player may start instead of at `known`, besides the very beginning. */
export const earlierStarts = (known: number) => ENDS.filter((n) => n < known);

/**
 * Half by ear and half read, spread over the range's lessons, each with its own lesson's letters
 * and marks, and no word twice. A word starts with one of its lesson's letters where the deck has
 * one. Never read aloud, and never a choice of recordings: only the ones by ear can be skipped.
 */
export function lettersRound(
  words: readonly Word[],
  { from, to }: Range,
  rand: () => number,
  choices: KnownChoices,
): Question[] {
  const half = ROUND_SIZE.letters / 2;
  const used = new Set<string>();
  const out: Question[] = [];
  for (let i = 0; i < ROUND_SIZE.letters; i++) {
    const lesson = from + 1 + (i % (to - from));
    const all: Question[] =
      i < half
        ? listenQuestions(words, lesson, rand, words.length)
        : readQuestions(words, lesson, rand, words.length, choices, false).filter(
            (q) => q.script !== 'sound',
          );
    const open = all.filter((q) => !used.has(q.word.id));
    const starts = (q: Question) => q.word.letters[0]?.lesson ?? 0;
    const found =
      open.find((q) => starts(q) === lesson) ??
      open.find((q) => starts(q) > from && starts(q) <= to) ??
      open[0];
    if (!found) continue;
    used.add(found.word.id);
    out.push(found);
  }
  return out;
}

/** Ten words drawn evenly from the range's chapters; listening, reading and recalling in turn. */
export function wordsRound(
  chapters: readonly (readonly CoreWord[])[],
  { from, to }: Range,
  rand: () => number,
): WordQuestion[] {
  const size = ROUND_SIZE.words;
  const span = to - from;
  const range = chapters.slice(from, to).flat();
  const chosen: CoreWord[] = [];
  for (let i = 0; i < size; i++) {
    const at = from + (span < size ? i % span : Math.floor(((i + rand()) * span) / size));
    const free = (w: CoreWord) => !chosen.includes(w);
    const own = (chapters[at] ?? []).filter(free);
    const pool = own.length ? own : range.filter(free);
    const word = pool[Math.floor(rand() * pool.length)];
    if (word) chosen.push(word);
  }
  return wordQuestions(shuffle(chosen, rand), chapters.slice(0, to).flat(), rand);
}
