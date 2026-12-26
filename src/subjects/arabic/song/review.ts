// Kept song lines as review cards (#527, docs/game/song-karaoke.md EARS 13): `song:<videoId>:<line>`.
// The line's text is read from the shared song at review time, never copied into a card.
import { comboBonus } from '../../../core/progress/combo.ts';
import type { ReviewGrade, ReviewStatus } from '../../../core/subject.ts';
import { normalizeArabic } from '../phrases/understood.ts';
import { shuffle } from '../core/coreWords.ts';
import { spellGrade, spellScore } from '../write/spell.ts';

/** The most lines a player keeps from one song (the database holds the same limit). */
export const KEEP_MAX = 10;
/** Cards in one review. */
export const SONG_CARDS = 10;
/** XP for each card answered right. */
export const XP_PER_CARD = 4;
/** A card is right when every blank was, on either try. */
export const sungBack = (tries: readonly (1 | 2 | null)[]) => tries.every((t) => t !== null);
export const songXp = (cards: readonly (readonly (1 | 2 | null)[])[]) =>
  cards.filter(sungBack).length * XP_PER_CARD + comboBonus(cards.map(sungBack));
/** A card with this many reviews or more hides two words. */
export const TWO_BLANKS_AT = 3;

export const songItemId = (video: string, line: number) => `song:${video}:${line}`;

export function parseSongItem(id: string): { video: string; line: number } | null {
  const m = /^song:([A-Za-z0-9_-]{11}):(\d{1,3})$/.exec(id);
  return m ? { video: m[1] as string, line: Number(m[2]) } : null;
}

/** A try, 1 or 2, that was right; null if neither was. */
export type Tries = 1 | 2 | null;
const RANK: Record<ReviewGrade, number> = { again: 0, hard: 1, good: 2, easy: 3 };

/** One grade for the card: its worst blank's (first try Good, second Hard, otherwise Again). */
export const songGrade = (tries: readonly Tries[]): ReviewGrade =>
  tries.map(spellGrade).reduce((a, b) => (RANK[b] < RANK[a] ? b : a), 'good');
/** The `listen` skill's score for the card: the blanks' mean. */
export const songScore = (tries: readonly Tries[]) =>
  tries.reduce((n, t) => n + spellScore(t), 0) / tries.length;

export interface Blank {
  /** Which word of the line is hidden. */
  at: number;
  answer: string;
  /** The answer among three other words of the song, shuffled. */
  choices: string[];
}

/** A line's words, split on spaces as the karaoke shows them. */
export const wordsOf = (ar: string) => ar.trim().split(/\s+/);
const key = normalizeArabic;

/**
 * The line's blanks: one, or two once the card has been reviewed `TWO_BLANKS_AT` times. A hidden
 * word is at least 2 letters and each blank has 3 other words of the song to hide among. Null if
 * the song can't make that (too few different words): the card is then skipped.
 */
export function makeBlanks(
  line: string,
  song: readonly string[],
  reps: number,
  rand: () => number,
  doubt: readonly number[] = [], // words the song still doubts are never the answer
): Blank[] | null {
  const words = wordsOf(line);
  // Other words of the song, none of them in this line (a choice that is already shown is no choice).
  const inLine = new Set(words.map(key));
  const pool = [...new Map(song.flatMap(wordsOf).map((w) => [key(w), w])).values()].filter(
    (w) => key(w).length >= 2 && !inLine.has(key(w)),
  );
  const hidable = shuffle(
    words.flatMap((w, at) => (key(w).length >= 2 && !doubt.includes(at) ? [at] : [])),
    rand,
  );
  const want = reps >= TWO_BLANKS_AT && hidable.length >= 3 ? 2 : 1;
  const blanks: Blank[] = [];
  for (const at of hidable.slice(0, want)) {
    const answer = words[at] as string;
    const others = shuffle(pool, rand).slice(0, 3);
    if (others.length < 3) return null;
    blanks.push({ at, answer, choices: shuffle([answer, ...others], rand) });
  }
  return blanks.length ? blanks.sort((a, b) => a.at - b.at) : null;
}

/**
 * The kept lines to review: those never reviewed or due, due ones first (most overdue first),
 * at most `SONG_CARDS`.
 */
export function pickDue(
  kept: readonly string[],
  status: ReadonlyMap<string, ReviewStatus>,
  now: Date,
): string[] {
  const due = kept.flatMap((id) => {
    const s = status.get(id);
    return !s ? [{ id, at: Infinity }] : s.due <= now ? [{ id, at: s.due.getTime() }] : [];
  });
  // Never-reviewed cards (Infinity) come after the due ones; `-` would make NaN of two of them.
  return due
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
    .slice(0, SONG_CARDS)
    .map((d) => d.id);
}
