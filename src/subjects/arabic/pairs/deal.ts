// Which cards an Arabic game of Pairs deals (#1914): up to six, each a recording and its Arabic.
// No two of a game may be right for one card. Not echo/pairs.ts, which is the well's sound pairs.
import type { Item } from '../../../core/content/schema.ts';
import { coreWordsFrom, shuffle } from '../core/coreWords.ts';
import { LETTERS, lettersOf, type Letter } from '../letters.ts';
import { metIds, type ArabicProgress } from '../progress.ts';

export const MOST = 6;
export const FEWEST = 4;

export interface GamePair {
  /** The deck word or the letter, e.g. `pcav:0685` or `letter:beh`. */
  id: string;
  /** The recording's path. */
  audio: string;
  arabic: string;
  /** Its writing, shown on the sound card when asked for. */
  latin: string;
  hebrew: string;
  meaning: string;
}

export type Game = { pairs: GamePair[] } | { missing: number };

// shortcut: the letter lessons have no recording of a letter's name or sound, so no letter is
// dealt. Put the paths here (by letter id) once there are some.
const LETTER_AUDIO: ReadonlyMap<string, string> = new Map();

/** What two cards may not share: a spelling (`=`) or a sound (`~`). */
interface Card {
  pair: GamePair;
  keys: string[];
}

// Sounds a Hebrew speaker may well not tell apart, or the deck's speakers merge: each as one.
const ALIKE: Record<string, string> = {
  ʂ: 's',
  ɖ: 'd',
  ʈ: 't',
  ʐ: 'z',
  ŧ: 't',
  đ: 'd',
  ɧ: 'h',
  q: 'k',
  e: 'i',
  o: 'u',
  θ: 't',
  ð: 'd',
  ħ: 'h', // the letters' IPA
};

/**
 * A romanization reduced to what surely sounds different: no stress or vowel length, no doubled
 * letters, no ع or catch, no final h, and the sounds above as one. Coarse on purpose: a word kept
 * out of one game costs nothing, two right answers do.
 */
export function soundKey(latin: string): string {
  return (
    latin
      .normalize('NFD')
      // Accents and length marks only: the caron of š stays, so ش isn't س.
      .replace(/[\u0300-\u0304]/g, '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/./gu, (c) => ALIKE[c] ?? c)
      .replace(/[^\p{L}]|[ʔʕːˤ]/gu, '')
      .replace(/(.)\1+/g, '$1')
      .replace(/(?<=.)h$/, '')
  );
}

/** A word may give two ways to say it ("a, b"): each counts. */
const soundsOf = (latin: string) => latin.split(/[,;/]/).map(soundKey).filter(Boolean);

function wordCards(
  progress: ArabicProgress,
  items: readonly Item[],
  known: ReadonlySet<string>,
): Card[] {
  const met = new Set(progress.words.met);
  return coreWordsFrom(items)
    .flat()
    .flatMap((w) => {
      const letters = lettersOf(w.arabic);
      const sounds = soundsOf(w.latin);
      // No romanization: nothing to write, and no telling what it sounds like.
      if (!met.has(w.deck) || !letters?.every((l) => known.has(l.id)) || !sounds.length) return [];
      const { deck: id, audio, arabic, latin, hebrew, meaning } = w;
      const spelled = letters.map((l) => l.id).join();
      return [
        {
          pair: { id, audio, arabic, latin, hebrew, meaning },
          keys: [`=${spelled}`, ...sounds.map((s) => `~${s}`)],
        },
      ];
    });
}

// A letter's sounds are its own IPA (`ʔ / aː`) and those the deck's speaker gives it (ث as s).
// Their keys are apart from the words': a letter's card is never a word's.
const letterCard = (l: Letter, audio: string): Card => ({
  pair: {
    id: l.id,
    audio,
    arabic: l.letter,
    latin: l.nameLatin,
    hebrew: l.hebrew,
    meaning: `the letter ${l.nameLatin}`,
  },
  keys: [...l.sound.split('/'), ...(l.saidAs ?? [])].map((s) => `letter~${soundKey(s)}`),
});

/** As many as fit, up to six, taking each card that shares nothing with those before it. */
function take(cards: readonly Card[]): Card[] {
  const used = new Set<string>();
  const out: Card[] = [];
  for (const c of cards) {
    if (out.length === MOST || c.keys.some((k) => used.has(k))) continue;
    c.keys.forEach((k) => used.add(k));
    out.push(c);
  }
  return out;
}

/** `take`, and when that fell short, again with the cards that block the fewest others first. */
function most(cards: readonly Card[]): Card[] {
  const first = take(cards);
  if (first.length === MOST) return first;
  const blocks = (c: Card) => cards.filter((o) => o.keys.some((k) => c.keys.includes(k))).length;
  const second = take([...cards].sort((a, b) => blocks(a) - blocks(b)));
  return second.length > first.length ? second : first;
}

/**
 * A game: words you've met on the word path and can read, then, while they are fewer than six,
 * letters you've met. Or how many more are needed to reach four.
 */
export function dealGame(
  progress: ArabicProgress,
  items: readonly Item[],
  rand: () => number,
  letterAudio: ReadonlyMap<string, string> = LETTER_AUDIO,
): Game {
  const known = new Set(metIds(progress));
  const words = most(shuffle(wordCards(progress, items, known), rand));
  const letters = LETTERS.flatMap((l) => {
    const audio = letterAudio.get(l.id);
    return audio && known.has(l.id) ? [letterCard(l, audio)] : [];
  });
  // The words are already apart from each other, so all of them stay and letters only fill up.
  const cards = take([...words, ...shuffle(letters, rand)]);
  if (cards.length < FEWEST) return { missing: FEWEST - cards.length };
  return {
    pairs: shuffle(
      cards.map((c) => c.pair),
      rand,
    ),
  };
}
