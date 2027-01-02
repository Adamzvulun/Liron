// The rules of Pairs (#1913): half the cards play a sound, half show a sign; two are turned over.
// Pure, and knows nothing of any subject: a subject hands over its pairs.
import type { ReactNode } from 'react';

export interface Pair {
  id: string;
  /** Sounds it: resolves when the sound has ended, or was stopped by `stop`; rejects if it can’t. */
  play(stop: AbortSignal): Promise<void>;
  /** What the sign card shows, with its language and direction. */
  sign: ReactNode;
  lang: string;
  dir: 'ltr' | 'rtl';
  /** The sound in writing, shown when asked for, or when it can’t play. */
  written: ReactNode;
  /** A name under the sign, for one easy to miss (“the comma”). */
  under?: string;
  /** How a screen reader names the sign and the writing. */
  signName: string;
  writtenName: string;
  /** A line shown once the pair is found. */
  meaning?: ReactNode;
  /** The meaning as a screen reader says it, where a found card’s name carries it. */
  meaningName?: string;
  /** Marks up a name for a screen reader (which parts are in another language). */
  say?: (name: string) => ReactNode;
}

export interface Card {
  pair: Pair;
  /** The card that plays the sound; else the one that shows the sign. */
  sound: boolean;
}

export interface Game {
  cards: readonly Card[];
  /** The places face up and not found: none, one or two. */
  open: readonly number[];
  found: ReadonlySet<number>;
  turns: number;
}

export type CardState = 'closed' | 'open' | 'found';

/** `random` answers from 0 up to, not including, 1. */
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const all = [...items];
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [all[i], all[j]] = [all[j] as T, all[i] as T];
  }
  return all;
}

export function deal(pairs: readonly Pair[], random: () => number): Game {
  const cards = pairs.flatMap((pair) => [
    { pair, sound: true },
    { pair, sound: false },
  ]);
  return { cards: shuffled(cards, random), open: [], found: new Set(), turns: 0 };
}

export const cardState = (game: Game, i: number): CardState =>
  game.found.has(i) ? 'found' : game.open.includes(i) ? 'open' : 'closed';

/** Turns card `i` up. The same game when that press changes nothing. */
export function turn(game: Game, i: number): Game {
  const card = game.cards[i];
  if (!card || game.open.length === 2 || cardState(game, i) !== 'closed') return game;
  const first = game.open[0];
  if (first === undefined) return { ...game, open: [i] };
  const other = game.cards[first] as Card;
  const turns = game.turns + 1;
  if (other.pair.id !== card.pair.id || other.sound === card.sound)
    return { ...game, open: [first, i], turns };
  return { ...game, open: [], found: new Set([...game.found, first, i]), turns };
}

/** Two that don’t belong together go face down again. */
export const turnBack = (game: Game): Game =>
  game.open.length === 2 ? { ...game, open: [] } : game;

export const finished = (game: Game) =>
  game.cards.length > 0 && game.found.size === game.cards.length;

/**
 * A card’s accessible name. A closed one says its place and no more. `writing`: the sounds are
 * shown in writing; `mute`: this card’s sound couldn’t play.
 */
export function cardName(game: Game, i: number, writing: boolean, mute: boolean): string {
  const state = cardState(game, i);
  const { pair, sound } = game.cards[i] as Card;
  const place = `Card ${i + 1}, ${state}`;
  if (state === 'closed') return place;
  if (state === 'found') {
    const meaning = pair.meaningName ? `, ${pair.meaningName}` : '';
    return `${place}: ${pair.signName}${meaning}`;
  }
  if (!sound) return `${place}: ${pair.signName}`;
  const what = mute ? 'a sound that couldn’t play' : 'a sound';
  return `${place}: ${what}${writing || mute ? `, ${pair.writtenName}` : ''}`;
}
