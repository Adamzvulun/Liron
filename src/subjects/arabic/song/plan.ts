import { normalizeArabic } from '../phrases/understood.ts';
import { markWords } from './mark.ts';
import type { SongLine } from './api.ts';

/** When the corner asks the singer again while the page is open: 30 s, then 1, 2, 4 and 8 minutes. */
export const RETRY_SECONDS = [30, 60, 120, 240, 480] as const;

/** The share (0 to 100, rounded) of a song's distinct words that are `known`. */
export function knownShare(lines: readonly SongLine[], known: ReadonlySet<string>): number {
  const words = new Map<string, boolean>();
  for (const l of lines)
    for (const w of markWords(l.ar, known, new Set()))
      words.set(normalizeArabic(w.word), w.status === 'known');
  const all = [...words.values()];
  return all.length ? Math.round((100 * all.filter(Boolean).length) / all.length) : 0;
}

/** A nudge in half seconds, kept within the database's -5 to 5. */
export const stepNudge = (nudge: number, by: 0.5 | -0.5) =>
  Math.min(5, Math.max(-5, Math.round((nudge + by) * 2) / 2));

/**
 * The Arabic of the words in lessons before `lesson`: taught, so known, with or without a card.
 * A player who finished the course passes the last lesson + 1.
 */
export function lessonKnown(
  lesson: number,
  reviews: readonly { lesson: number; words: readonly { deck: string }[] }[],
  arabic: ReadonlyMap<string, string>,
): string[] {
  return reviews
    .filter((r) => r.lesson < lesson)
    .flatMap((r) => r.words.flatMap((w) => arabic.get(w.deck) ?? []));
}
