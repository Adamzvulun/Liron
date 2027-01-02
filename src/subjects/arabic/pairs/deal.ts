// Which cards an Arabic game of Pairs deals (#1914): up to six, each a recording and its Arabic.
// Words, or with fewer than six of them, letters, each with a word that starts with it. Never
// both in one game, and no two cards of a game may be right for one card. Not echo/pairs.ts,
// which is the well's sound pairs.
import type { Item } from '../../../core/content/schema.ts';
import { coreWordsFrom, shuffle } from '../core/coreWords.ts';
import { LETTERS, lettersOf, type Letter } from '../letters.ts';
import { askable, latinOf, saysStart } from '../lesson/questions.ts';
import { dropGroups } from '../phrases/hebrew.ts';
import { metIds, type ArabicProgress } from '../progress.ts';
import { spokenHebrew, wordsFrom, type Word } from '../words.ts';

export const MOST = 6;
export const FEWEST = 4;

export interface GamePair {
  /** The deck word or the letter, e.g. `pcav:0685` or `letter:beh`. */
  id: string;
  /** The recording's path. */
  audio: string;
  arabic: string;
  /** The recording's writing, shown on the sound card when asked for. */
  latin: string;
  hebrew: string;
  meaning: string;
}

/** A game to play, or how many more letters or words are needed for one. */
export type Game =
  { kind: 'words' | 'letters'; pairs: GamePair[] } | { missing: number; of: 'words' | 'letters' };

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

/**
 * The keys of every way a romanization may be read. It may give two ("a, b"). Brackets hold a
 * sound that may be left out (tál(a)t), another form or a note: read without them, with them, and
 * a bracketed word alone (a key of under 3 letters is a note, such as (m)).
 */
function soundsOf(latin: string): string[] {
  const groups: string[] = [];
  const without = dropGroups(latin, (g) => {
    groups.push(g);
    return false;
  });
  const keys = (s: string) => s.split(/[,;/]/).map(soundKey).filter(Boolean);
  return [
    ...keys(without),
    ...keys(latin.replace(/[()]/g, '')),
    ...groups.flatMap(keys).filter((k) => k.length > 2),
  ];
}

interface WordCard {
  pair: GamePair;
  /** What two cards may not share: a spelling (`=`) or a sound (`~`). */
  keys: string[];
}

function wordCards(
  progress: ArabicProgress,
  items: readonly Item[],
  known: ReadonlySet<string>,
): WordCard[] {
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

const sameWord = (a: WordCard, b: WordCard) => a.keys.some((k) => b.keys.includes(k));

interface LetterCard {
  pair: GamePair;
  letter: Letter;
  word: Word;
  /** The first sound of each way the recording's word may be read. */
  starts: string[];
}

/** A letter's sounds: its own IPA (`ʔ / aː`) and those the deck's speaker gives it (ث as s). */
const letterSounds = (l: Letter) => [...l.sound.split('/'), ...(l.saidAs ?? [])].map(soundKey);

/**
 * Whether the two can't share a game: one letter, or either recording could be taken for the
 * other's letter, by the letters' sounds or by how the two words really start (ض said as ز).
 */
function sameLetter(a: LetterCard, b: LetterCard): boolean {
  const mine = letterSounds(a.letter);
  return (
    a.letter === b.letter ||
    letterSounds(b.letter).some((s) => mine.includes(s)) ||
    a.starts.some((s) => b.starts.includes(s)) ||
    saysStart(a.letter, b.word) ||
    saysStart(b.letter, a.word)
  );
}

/**
 * For each letter you've met, the lesson words that start with it, as the Listen questions ask:
 * the letters in random order, so the first of a letter's words that fits is a random one.
 */
function letterCards(
  items: readonly Item[],
  known: ReadonlySet<string>,
  rand: () => number,
): LetterCard[] {
  const words = shuffle(askable(wordsFrom(items), known), rand);
  return shuffle(LETTERS, rand).flatMap((letter) =>
    words.flatMap((word) => {
      if (word.letters[0]?.id !== letter.id) return [];
      const latin = latinOf(word);
      const starts = soundsOf(latin).map((k) => k.charAt(0));
      // No romanization: nothing to write, and no telling how it starts.
      if (!starts.length) return [];
      const pair = {
        id: letter.id,
        audio: word.audio,
        arabic: letter.letter,
        latin,
        hebrew: spokenHebrew(word),
        // The word in Arabic, with its first meaning only (docs/design/pairs/).
        meaning: `${letter.nameLatin}, as\u00a0in ${word.arabic} (${word.meaning.split(';')[0]})`,
      };
      return [{ pair, letter, word, starts }];
    }),
  );
}

/** As many as fit, up to six, taking each card that clashes with none before it. */
function take<T>(cards: readonly T[], clash: (a: T, b: T) => boolean): T[] {
  const out: T[] = [];
  for (const c of cards) if (out.length < MOST && !out.some((o) => clash(o, c))) out.push(c);
  return out;
}

/** `take`, and when that fell short, again with the cards that block the fewest others first. */
function most<T>(cards: readonly T[], clash: (a: T, b: T) => boolean): T[] {
  const first = take(cards, clash);
  if (first.length === MOST) return first;
  const blocks = new Map(cards.map((c) => [c, cards.filter((o) => clash(c, o)).length]));
  const second = take(
    [...cards].sort((a, b) => (blocks.get(a) ?? 0) - (blocks.get(b) ?? 0)),
    clash,
  );
  return second.length > first.length ? second : first;
}

/**
 * A game: six of the words you've met on the word path and can read. With fewer, the letters
 * you've met; with under four of those, four or five words; else what is missing for one.
 */
export function dealGame(
  progress: ArabicProgress,
  items: readonly Item[],
  rand: () => number,
): Game {
  const known = new Set(metIds(progress));
  const words = most(shuffle(wordCards(progress, items, known), rand), sameWord);
  const game = (kind: 'words' | 'letters', cards: readonly { pair: GamePair }[]): Game => ({
    kind,
    pairs: shuffle(
      cards.map((c) => c.pair),
      rand,
    ),
  });
  if (words.length === MOST) return game('words', words);
  const letters = most(letterCards(items, known, rand), sameLetter);
  if (letters.length >= FEWEST) return game('letters', letters);
  if (words.length >= FEWEST) return game('words', words);
  // Name the nearer of the two.
  return words.length > letters.length
    ? { missing: FEWEST - words.length, of: 'words' }
    : { missing: FEWEST - letters.length, of: 'letters' };
}
