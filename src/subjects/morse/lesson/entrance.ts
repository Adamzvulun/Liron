// The entrance test (#1549): which chapter each round asks about, which letters it plays and how
// many letters count as known at the end. Pure; the screen is Entrance.tsx.

import { MORSE_CHARS } from '../code.ts';
import { CHAPTERS } from '../questline.ts';

export const ROUND_LETTERS = 30;
/**
 * Of a later chapter's round, the letters that are its own. The rest are the last ones before it,
 * each once: the whole chapter before, which a round may never ask about itself.
 */
const OWN_LETTERS = 22;
const KOCH = MORSE_CHARS.map((c) => c.char);

/** How many letters, in Koch order, are open by the end of chapter `n` (0 for none). */
export const endOf = (n: number) =>
  CHAPTERS.slice(0, n).reduce((sum, c) => sum + c.letters.length, 0);

/**
 * The search, from each round's pass or fail so far: chapter 2; passed, then 4, and then 5 or
 * (failed) 3; failed, then 1. Answers the next round's chapter, or how many letters are known.
 */
export function search([first, second, third]: readonly boolean[]):
  { chapter: number } | { known: number } {
  if (first === undefined) return { chapter: 2 };
  if (!first) return second === undefined ? { chapter: 1 } : { known: endOf(second ? 1 : 0) };
  if (second === undefined) return { chapter: 4 };
  if (third === undefined) return { chapter: second ? 5 : 3 };
  return { known: endOf(second ? (third ? 5 : 4) : third ? 3 : 2) };
}

/** A round about one chapter: mostly its own letters, each at least twice. */
export function roundLetters(chapter: number, random: () => number = Math.random): string[] {
  const before = KOCH.slice(0, endOf(chapter - 1));
  const own = KOCH.slice(before.length, endOf(chapter));
  const some = (from: readonly string[], n: number) =>
    Array.from({ length: n }, () => from[Math.floor(random() * from.length)] as string);
  const mine = before.length ? OWN_LETTERS : ROUND_LETTERS;
  const letters = [
    ...own,
    ...own,
    ...some(own, mine - 2 * own.length),
    ...before.slice(-(ROUND_LETTERS - mine)),
  ];
  for (let i = letters.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [letters[i], letters[j]] = [letters[j] as string, letters[i] as string];
  }
  return letters;
}
