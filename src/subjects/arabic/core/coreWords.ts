// The word path (#160, E11): its words in chapters of 30 (wordChapters.ts, from
// content/arabic/core-words.json, #159, #163). That file holds only deck ids and our glosses; the Arabic,
// the Latin and the recordings come from the private deck (ADR 0011).
import mak from '../../../../content/arabic/maknuune-words.json' with { type: 'json' };
import type { Item } from '../../../core/content/schema.ts';
import { loadAgain } from '../../../core/loadAgain.ts';
import { comboBonus } from '../../../core/progress/combo.ts';
import type { ReviewGrade } from '../../../core/subject.ts';
import { caphiToLatin } from '../caphi.ts';
import { dropGroups, latinToHebrew } from '../phrases/hebrew.ts';
import type { OwnSentence } from './ownSentences.ts';
import { SHARED_ROOTS, type Kin } from './sharedRoots.ts';
import { VERB_SHAPES, type Binyan } from './verbShapes.ts';
import { WORD_CHAPTERS } from './wordChapters.ts';
import { WORD_KINDS, WORD_TWINS } from './wordKinds.ts';
import { nearest, shuffle } from './wrongAnswers.ts';

export { WORD_CHAPTERS, type WordChapter } from './wordChapters.ts';
export { shuffle } from './wrongAnswers.ts';

/** Our own sentences by deck word, loaded on demand: the Caravanserai opens without them. */
const ownSentences = loadAgain(() => import('./ownSentences.ts'));
export const loadOwnSentences = () => ownSentences().then((m) => m.OWN_SENTENCES);

/** A session: due words first, then up to NEW_PER_SESSION new ones, then words you know. */
export const SESSION_WORDS = 12;
export const NEW_PER_SESSION = 5;
const CHOICES = 4;

export interface DeckLine {
  arabic: string;
  latin: string;
  english: string;
  audio: string;
}

export interface CoreWord {
  /** The deck item, e.g. `pcav:0685`. */
  deck: string;
  /** The spaced-repetition item: `word:pcav:0685`. */
  itemId: string;
  chapter: number;
  arabic: string;
  latin: string;
  /** How it sounds, in Hebrew letters (from the deck's Latin). */
  hebrew: string;
  meaning: string;
  audio: string;
  /** A deck sentence that uses the word, with its recording and deck id, when the deck has one. */
  sentence?: DeckLine & { deck: string };
  /** Otherwise our own sentence (#164), text only: no recording, so it isn't shadowed. */
  written?: { arabic: string; latin: string; hebrew: string; english: string };
  /** The Hebrew word that shares its root, if one does (ADR 0002). */
  kin?: Kin;
  /** The Hebrew binyan its shape matches, for a verb that has one (ADR 0002). */
  shape?: Binyan;
  /** Its root as Maknuune writes it, e.g. `ك.ت.ب` (#781): its own, or a lemma's spelled alike. */
  root?: string;
}

export const itemIdOf = (deck: string) => `word:${deck}`;

/** How many verbs of the same shape a card lists. */
export const MATES = 6;

/**
 * Other verbs of a word's shape from its chapter and the ones before it, latest first: what the
 * pattern badge opens to.
 */
export function shapeMates(word: CoreWord, pool: readonly CoreWord[], n = MATES): CoreWord[] {
  if (!word.shape) return [];
  return pool
    .filter((w) => w.shape === word.shape && w.chapter <= word.chapter && w.deck !== word.deck)
    .sort((a, b) => b.chapter - a.chapter)
    .slice(0, n);
}

/** Deck notes that don't belong on a card: blanks ("__ واحد"), "[pl.]" tags, construct forms. */
const tidy = (s: string) =>
  dropGroups(s, (g) => !g.includes('_'))
    .replace(/_+\s*/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export function line(item: Item | undefined): DeckLine | undefined {
  const d = item?.data as { arabic?: unknown; pronunciation?: unknown; english?: unknown };
  const audio = item?.media.find((m) => m.kind === 'audio')?.path;
  if (!item || !audio || typeof d.arabic !== 'string') return undefined;
  return {
    arabic: tidy(d.arabic),
    latin: tidy(typeof d.pronunciation === 'string' ? d.pronunciation : ''),
    english: typeof d.english === 'string' ? d.english.trim() : '',
    audio,
  };
}

/** A word's Arabic without its vowel marks, shadda or tatweel, to tell which words look alike. */
const bareArabic = (arabic: string) => arabic.replace(/[\u064b-\u0652\u0670\u0640]/g, '');

const MAK = 'mak:';
const MAK_WORDS = new Map(mak.words.map((w) => [`${MAK}${w.id}`, w]));
/** A root by bare spelling, from every Maknuune lemma; NTWS (a loanword's "no root") is left out. */
const ROOTS = new Map(
  mak.words.filter((w) => w.root !== 'NTWS').map((w) => [bareArabic(w.lemma), w.root] as const),
);

/** A Maknuune word as a card line: no deck, a made voice from /audio/, none when a deck word is spelled alike. */
function makLine(deck: string, deckBare: ReadonlySet<string>): DeckLine | undefined {
  const w = MAK_WORDS.get(deck);
  if (!w || deckBare.has(bareArabic(w.lemma))) return undefined;
  return {
    arabic: w.lemma,
    latin: caphiToLatin(w.caphi),
    english: w.gloss.replace(/;\s*/g, '; '),
    audio: `/audio/words/${w.id}.mp3`,
  };
}

/**
 * Every chapter's words from the deck's items; a word the deck lacks is left out. A word with no
 * deck sentence takes ours from `ownSentences` (see `loadOwnSentences`).
 */
export function coreWordsFrom(
  items: readonly Item[],
  ownSentences: ReadonlyMap<string, OwnSentence> = new Map(),
): CoreWord[][] {
  const byId = new Map(items.map((i) => [i.id, i]));
  // The deck isn't public, so a Maknuune word the player's deck already teaches is skipped here.
  const deckBare = new Set(
    WORD_CHAPTERS.flatMap((c) => c.words)
      .filter((w) => !w.deck.startsWith(MAK))
      .flatMap((w) => line(byId.get(w.deck))?.arabic ?? [])
      .map(bareArabic),
  );
  return WORD_CHAPTERS.map((c) =>
    c.words.flatMap((w) => {
      const own = w.deck.startsWith(MAK) ? makLine(w.deck, deckBare) : line(byId.get(w.deck));
      if (!own) return [];
      const said = w.sentence ? line(byId.get(w.sentence)) : undefined;
      const sentence = said && w.sentence ? { ...said, deck: w.sentence } : undefined;
      const mine = sentence ? undefined : ownSentences.get(w.deck);
      const kin = SHARED_ROOTS.get(w.deck);
      const shape = VERB_SHAPES.get(w.deck);
      const root = ROOTS.get(bareArabic(own.arabic));
      const written = mine && {
        arabic: mine.arabic,
        latin: mine.latin,
        hebrew: latinToHebrew(mine.latin),
        english: mine.english,
      };
      return [
        {
          deck: w.deck,
          itemId: itemIdOf(w.deck),
          chapter: c.chapter,
          arabic: own.arabic,
          latin: own.latin,
          hebrew: latinToHebrew(own.latin),
          meaning: w.gloss,
          audio: own.audio,
          ...(sentence ? { sentence } : {}),
          ...(written ? { written } : {}),
          ...(kin ? { kin } : {}),
          ...(shape ? { shape } : {}),
          ...(root ? { root } : {}),
        },
      ];
    }),
  );
}

/** The words you've met, grouped by root (#781), in teaching order. */
export function byRoot(
  words: readonly CoreWord[],
  met: ReadonlySet<string>,
): Map<string, CoreWord[]> {
  const groups = new Map<string, CoreWord[]>();
  for (const w of words)
    if (w.root && met.has(w.deck)) groups.set(w.root, [...(groups.get(w.root) ?? []), w]);
  return groups;
}

type Rand = () => number;

/**
 * A session's words: due ones (from any chapter you've reached) first, then up to 5 words you
 * haven't met, in teaching order (any left in earlier chapters first, then your chapter's), then
 * words you've met, shuffled. A chapter only passes once all its words are met (review,
 * 2026-11-15), and words an older version skipped come back this way.
 */
export function pickSession(
  chapters: readonly (readonly CoreWord[])[],
  chapter: number,
  met: ReadonlySet<string>,
  due: ReadonlySet<string>,
  rand: Rand,
  size = SESSION_WORDS,
): { words: CoreWord[]; fresh: CoreWord[] } {
  const reached = chapters.slice(0, chapter).flat();
  const dueWords = shuffle(
    reached.filter((w) => met.has(w.deck) && due.has(w.itemId)),
    rand,
  ).slice(0, size);
  const fresh = reached
    .filter((w) => !met.has(w.deck))
    .slice(0, Math.min(NEW_PER_SESSION, size - dueWords.length));
  const taken = new Set([...dueWords, ...fresh].map((w) => w.deck));
  const known = shuffle(
    reached.filter((w) => met.has(w.deck) && !taken.has(w.deck)),
    rand,
  ).slice(0, size - taken.size);
  return { words: shuffle([...dueWords, ...fresh, ...known], rand), fresh };
}

export type WordQuestionKind = 'listen' | 'read' | 'recall';

export interface WordQuestion {
  kind: WordQuestionKind;
  word: CoreWord;
  /** Listen and Read: meanings to pick from. Recall: the Arabic of 4 words. */
  choices: string[];
  answer: string;
}

/** The Glicko skill a question rates: recall is reading the Arabic choices. */
export const skillOf = (kind: WordQuestionKind) => (kind === 'listen' ? 'listen' : 'read');

/** Kinds close enough to stand in when one has too few words (#1855). */
const NEIGHBORS = [
  ['number', 'ordinal number'],
  ['question', 'sentence', 'greeting or set phrase'],
  ['day of the week', 'month', 'when', 'length of time'],
  ['food', 'fruit, vegetable or spice', 'drink'],
  ['job', 'person', 'family'],
  ['color', 'adjective'],
];

/** A gloss’s senses without its notes: "army; the military (the forces)" or "garden, yard" has two. */
const senses = (meaning: string) => {
  let found = SENSES.get(meaning);
  if (!found) {
    found = meaning
      .replace(/\([^()]*\)/g, '')
      .toLowerCase()
      .split(/[;,]/)
      .map((s) => s.trim().replace(/[.!?…]+$/, ''))
      .filter(Boolean);
    SENSES.set(meaning, found);
  }
  return found;
};
/** Kept: every question reads the whole pool’s. */
const SENSES = new Map<string, string[]>();

/** A gloss’s notes: "(to a man)", "(father’s side)". */
const notes = (meaning: string) => (meaning.match(/\([^()]*\)/g) ?? []).join('').toLowerCase();

/** Two words that could both be right, or that show each other to be wrong. */
function twins(a: CoreWord, b: CoreWord): boolean {
  if (a.meaning === b.meaning || WORD_TWINS.get(a.deck)?.has(b.deck)) return true;
  // Two notes that differ tell the words apart (you, to a man or to a woman); one note alone doesn’t.
  const [x, y] = [notes(a.meaning), notes(b.meaning)];
  if (x && y && x !== y) return false;
  const theirs = senses(b.meaning);
  return senses(a.meaning).some((s) => theirs.includes(s));
}

/** Whether `a` is at most `max` letters from `b`. */
function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        (next[j - 1] as number) + 1,
        (row[j] as number) + 1,
        (row[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return (row[b.length] as number) <= max;
}

/** Yes or no, never how much: a ranking would give one word the same three every time. */
function alike(a: CoreWord, b: CoreWord): boolean {
  const x = bareArabic(a.arabic).replace(/^ال/, '');
  const y = bareArabic(b.arabic).replace(/^ال/, '');
  return (
    (!!a.root && a.root === b.root) ||
    x.slice(0, 2) === y.slice(0, 2) ||
    within(x, y, Math.min(x.length, y.length) <= 3 ? 1 : 2)
  );
}

type Score = (word: CoreWord, kind: WordQuestionKind) => (other: CoreWord) => number;

/**
 * How near a wrong answer stands (#1855): the same kind of word first, then a neighbor kind, then
 * any; within each, the same chapter first.
 */
const closeness: Score = (word) => {
  const kind = WORD_KINDS.get(word.deck);
  const near = NEIGHBORS.find((n) => n.includes(kind ?? ''));
  return (other) => {
    const its = WORD_KINDS.get(other.deck) ?? '';
    const level = its === kind ? 4 : near?.includes(its) ? 2 : 0;
    const chapter = other.chapter === word.chapter ? 1 : 0;
    return level + chapter;
  };
};

/** The monthly check’s choosing: the same chapter first, whatever the kind. */
export const sameChapter: Score = (word) => (other) => (other.chapter === word.chapter ? 1 : 0);

/** The words a lesson may draw wrong answers from: no chapter past yours, or past those asked. */
export const reachedWords = (
  chapters: readonly (readonly CoreWord[])[],
  chapter: number,
  asked: readonly CoreWord[],
) => chapters.slice(0, Math.max(chapter, ...asked.map((w) => w.chapter))).flat();

/**
 * One question a word, taking turns: listen, read, recall. Wrong choices come from the pool, the
 * highest `score` first.
 */
export function wordQuestions(
  words: readonly CoreWord[],
  pool: readonly CoreWord[],
  rand: Rand,
  kinds: readonly WordQuestionKind[] = ['listen', 'read', 'recall'],
  score: Score = closeness,
): WordQuestion[] {
  return words.map((word, i) => {
    const kind = kinds[i % kinds.length] ?? 'listen';
    const field = (w: CoreWord) => (kind === 'recall' ? w.arabic : w.meaning);
    const answer = field(word);
    // A second word for the same thing (two words for *belt*) is never a wrong choice, and
    // neither is a word written the same way with another meaning (*dry* and *stubborn*): when
    // you hear or read the Arabic, its meaning would be right too.
    const bare = bareArabic(word.arabic);
    const open = pool.filter((w) => field(w) && bareArabic(w.arabic) !== bare && !twins(word, w));
    const near = score(word, kind);
    const ranked = nearest(open, near, open.length, rand);
    const wrong: CoreWord[] = [];
    // Two that mean the same, side by side, would both be plainly wrong.
    const free = (w: CoreWord) => !wrong.some((x) => field(x) === field(w) || twins(x, w));
    while (wrong.length < CHOICES - 1) {
      const at = ranked.findIndex(free);
      let next = ranked[at];
      if (!next) break;
      // In Arabic choices, look-alikes come in pairs: one beside the answer, then two alike. A set
      // that all resembled the answer would leave it in the middle, to be picked without reading it.
      const [first, second] = wrong;
      const beside =
        kind !== 'recall'
          ? undefined
          : !first
            ? word
            : second && alike(word, first)
              ? second
              : undefined;
      if (beside) {
        const top = near(next);
        for (let i = at; i < ranked.length && near(ranked[i] as CoreWord) === top; i++) {
          const w = ranked[i] as CoreWord;
          if (free(w) && alike(beside, w)) {
            next = w;
            break;
          }
        }
      }
      wrong.push(next);
    }
    return { kind, word, answer, choices: shuffle([answer, ...wrong.map(field)], rand) };
  });
}

export const gradeOf = (right: boolean): ReviewGrade => (right ? 'good' : 'again');

/** XP: 2 a right answer (about 10 a minute), a combo bonus, and 20 for passing a chapter. */
export const CHAPTER_BONUS = 20;
export const wordXp = (answers: readonly { right: boolean }[], passed: boolean) =>
  2 * answers.filter((a) => a.right).length +
  comboBonus(answers.map((a) => a.right)) +
  (passed ? CHAPTER_BONUS : 0);
