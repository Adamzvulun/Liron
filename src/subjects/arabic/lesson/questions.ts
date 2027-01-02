// One script session's questions (#38, #41): Listen (hear a word, pick its first letter) and
// Read (see a word, pick how it sounds, in Hebrew letters). Built from the deck's words and the
// letters you know; the letter you're likeliest to confuse is always among the choices.
import {
  dotSiblings,
  inHebrew,
  lettersOf,
  lettersUpTo,
  lookalikes,
  type Letter,
  LESSONS,
} from '../letters.ts';
import {
  inHebrewVowelled,
  marksIn,
  marksUpTo,
  vowelSwaps,
  withMarks,
  type Mark,
} from '../marks.ts';
import { readableWith, untagged, type Word } from '../words.ts';

export const LISTEN_COUNT = 10;
export const READ_COUNT = 8;
const CHOICES = 4;

export interface ListenQuestion {
  kind: 'listen';
  word: Word;
  answer: Letter;
  choices: Letter[];
}

export interface ReadQuestion {
  kind: 'read';
  word: Word;
  /** The word as shown: with the marks you know, or bare (no marks) once they start fading. */
  shown: string;
  /** The marks shown, so each one's review counts this answer. */
  marks: readonly Mark[];
  /**
   * The right choice: the word in Hebrew letters (niqqud when it has marks), in Latin, or its
   * recording's path.
   */
  answer: string;
  /**
   * The choices: Hebrew letters first. Once the word's letters are well known, recordings to
   * pick from (or Latin, if you chose it). Last, none at all (`say`): you read it aloud, hear the
   * speaker and say whether you had it (the last fade, arabic-script-lessons.md §5).
   */
  script: 'he' | 'sound' | 'latin' | 'say';
  choices: string[];
}

/** How a well-known word's choices are given: recordings (the default) or Latin letters. */
export type KnownChoices = 'sound' | 'latin';

/** A word's choices stop being Hebrew once all its letters were taught this many lessons ago. */
export const LATIN_AFTER = 2;

/**
 * The last fade: once all a word's letters were taught this many lessons ago, every other such
 * word has no choices. You read it aloud, hear it, and say whether you read it right.
 */
export const SAY_AFTER = 4;

/** The deck's romanisation without its notes ("nās [pl.]" → "nās"). */
export const latinOf = (w: Word) => untagged(w.sound);

/** From this lesson on, every other Read word is shown bare: real signs and messages are. */
export const FADE_FROM = 4;

export type Question = ListenQuestion | ReadQuestion;

type Rand = () => number;

function shuffle<T>(list: readonly T[], rand: Rand): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

/** Picks n, preferring `first` (shuffled), then the rest; no repeats. */
function pick<T>(first: readonly T[], rest: readonly T[], n: number, rand: Rand): T[] {
  const out = shuffle(first, rand).slice(0, n);
  for (const x of shuffle(rest, rand)) {
    if (out.length >= n) break;
    if (!out.includes(x)) out.push(x);
  }
  return out;
}

/** Short words read best and are quickest to hear. */
const short = (w: Word) => w.letters.length <= 6;

/** Whether the word's first letter is said with another letter's sound (its `saidAs`). */
export function heardAsAnother(w: Word): boolean {
  return saysStart(w.letters[0], w);
}

/** Whether `l` can be said with the sound `w` starts with (its `saidAs`, ض as d). */
export const saysStart = (l: Letter | undefined, w: Word) => {
  const start = latinOf(w)
    .replace(/^[^\p{L}]+/u, '')
    .toLowerCase();
  return (l?.saidAs ?? []).some((s) => start.startsWith(s));
};

/**
 * The words fair to ask a first letter of, to someone who knows `known`. Alif rarely starts a
 * spoken word (its hamza does), so it's asked in the middle only: skip it. A word whose first
 * letter the speaker says as another letter's sound (ثانوي as sānawi) would mark a right ear
 * wrong, so it isn't asked.
 */
export const askable = (words: readonly Word[], known: ReadonlySet<string>): Word[] =>
  words.filter(
    (w) =>
      short(w) &&
      w.letters[0]?.letter !== 'ا' &&
      known.has(w.letters[0]?.id ?? '') &&
      !heardAsAnother(w),
  );

/** Hear a word, pick its first letter: mostly the lesson's new letters, some older ones. */
export function listenQuestions(
  words: readonly Word[],
  lesson: number,
  rand: Rand,
  count = LISTEN_COUNT,
): ListenQuestion[] {
  const known = lettersUpTo(lesson);
  const fresh = new Set(LESSONS[lesson - 1]?.letters.map((l) => l.id));
  const usable = askable(words, new Set(known.map((k) => k.id)));
  const freshWords = usable.filter((w) => fresh.has(w.letters[0]?.id ?? ''));
  const chosen = pick(freshWords, usable, count, rand);
  return chosen.map((word) => {
    const answer = word.letters[0] as Letter;
    // Nor is a wrong choice that can be said with the word's own first sound (ض for دار).
    const fair = (l: Letter) => known.some((k) => k.id === l.id) && !saysStart(l, word);
    const near = lookalikes(answer).filter(fair);
    const others = known.filter((l) => l.id !== answer.id && l.letter.length === 1 && fair(l));
    const wrong = pick(near.slice(0, 2), others, CHOICES - 1, rand);
    return { kind: 'listen', word, answer, choices: shuffle([answer, ...wrong], rand) };
  });
}

/**
 * See a word you can read, pick its sound. The word shows the marks you know, and the choices
 * carry them as niqqud: one wrong choice is often the same word with a vowel changed, so the
 * marks are read too. Other readable words make the rest. From FADE_FROM, every other word is
 * shown bare, with bare choices, unless only its marks tell it from another word.
 */
/**
 * The word with one letter swapped for a known letter that differs only in its dots (بيت → تيت),
 * keeping its marks: the distractor that makes you read the dots (full review, concern 3).
 */
export function dotSwaps(word: string, known: ReadonlySet<string>): string[] {
  const out: string[] = [];
  const chars = [...word];
  chars.forEach((c, i) => {
    const letter = lettersOf(c)?.[0];
    if (!letter || letter.letter !== c) return;
    for (const twin of dotSiblings(letter)) {
      if (known.has(twin.id))
        out.push([...chars.slice(0, i), twin.letter, ...chars.slice(i + 1)].join(''));
    }
  });
  return out;
}

export function readQuestions(
  words: readonly Word[],
  lesson: number,
  rand: Rand,
  count = READ_COUNT,
  mode: KnownChoices = 'sound',
  /** Whether a word may be read aloud with no choices; a trial's answers are all checked. */
  aloud = true,
): ReadQuestion[] {
  const known = new Set(lettersUpTo(lesson).map((l) => l.id));
  const fresh = new Set(LESSONS[lesson - 1]?.letters.map((l) => l.id));
  const marks = marksUpTo(lesson);
  const readable = readableWith(words, known).filter(short);
  const withFresh = readable.filter((w) => w.letters.some((l) => fresh.has(l.id)));
  const chosen = pick(withFresh, readable, count, rand);
  const spell = (w: Word, bare: boolean) =>
    bare ? w.hebrew : (inHebrewVowelled(withMarks(w.arabic, marks)) ?? w.hebrew);
  const latinPool = [...new Set(readable.map(latinOf))].filter((l) => l && !/\s/.test(l));
  return chosen.map((word, i): ReadQuestion => {
    // A homograph keeps its marks: without them it could be either word.
    const bare = lesson >= FADE_FROM && i % 2 === 1 && !word.homograph;
    const shown = withMarks(word.arabic, bare ? [] : marks);
    const latin = latinOf(word);
    const wellKnown = word.letters.every((l) => l.lesson <= lesson - LATIN_AFTER);
    const longKnown = word.letters.every((l) => l.lesson <= lesson - SAY_AFTER);
    if (aloud && longKnown && i % 2 === 0) {
      return {
        kind: 'read',
        word,
        shown,
        marks: bare ? [] : marksIn(shown),
        answer: word.audio,
        script: 'say',
        choices: [],
      };
    }
    if (wellKnown && mode === 'sound') {
      // Other readable words that sound different: similar length, so length alone doesn't tell.
      const others = [
        ...new Map(
          readable
            .filter((w) => w.audio !== word.audio && w.arabic !== word.arabic)
            .map((w) => [w.audio, w]),
        ).values(),
      ];
      const close = others.filter((w) => Math.abs(w.letters.length - word.letters.length) <= 1);
      const wrong = pick(close, others, CHOICES - 1, rand);
      return {
        kind: 'read',
        word,
        shown,
        marks: bare ? [] : marksIn(shown),
        answer: word.audio,
        script: 'sound',
        choices: shuffle([word.audio, ...wrong.map((w) => w.audio)], rand),
      };
    }
    if (latin && wellKnown) {
      const pool = latinPool.filter((l) => l !== latin);
      const close = pool.filter((l) => Math.abs(l.length - latin.length) <= 2);
      return {
        kind: 'read',
        word,
        shown,
        marks: bare ? [] : marksIn(shown),
        answer: latin,
        script: 'latin',
        choices: shuffle([latin, ...pick(close, pool, CHOICES - 1, rand)], rand),
      };
    }
    const answer = spell(word, bare);
    const hebrewOf = (arabic: string) =>
      bare ? inHebrew(lettersOf(arabic) ?? []) || null : inHebrewVowelled(arabic);
    const dots = [...new Set(dotSwaps(shown, known).map(hebrewOf))].filter(
      (h): h is string => !!h && h !== answer,
    );
    const swaps = bare
      ? []
      : [...new Set(vowelSwaps(shown).map((w) => inHebrewVowelled(w)))].filter(
          (h): h is string => !!h && h !== answer && !dots.includes(h),
        );
    // One wrong choice differs only in a letter's dots, one only in a vowel; the rest are other
    // readable words of about the same length.
    const near = [...shuffle(dots, rand).slice(0, 1), ...shuffle(swaps, rand).slice(0, 1)];
    const pool = [...new Set(readable.map((w) => spell(w, bare)))].filter(
      (h) => h !== answer && !near.includes(h),
    );
    const close = pool.filter((h) => Math.abs(h.length - answer.length) <= 2);
    const wrong = [...near, ...pick(close, pool, CHOICES - 1 - near.length, rand)];
    return {
      kind: 'read',
      word,
      shown,
      marks: bare ? [] : marksIn(shown),
      answer,
      script: 'he',
      choices: shuffle([answer, ...wrong], rand),
    };
  });
}

/** Every recording a session can play: its words, and the choices of a recording question. */
export function sessionAudio(questions: readonly Question[]): string[] {
  return [
    ...new Set(
      questions.flatMap((q) =>
        q.kind === 'read' && q.script === 'sound' ? [q.word.audio, ...q.choices] : [q.word.audio],
      ),
    ),
  ];
}

/** A seeded random number generator (mulberry32), so a session can be replayed in tests. */
export function seeded(seed: number): Rand {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Past this many characters, a choice reads better one to a row on a phone (review, 2026-11-15). */
export const LONG_CHOICE = 28;

/** Whether any choice is a sentence rather than a word, so the choices stack. */
export function longChoices(choices: readonly string[]): boolean {
  return choices.some((c) => c.length > LONG_CHOICE);
}

/** Whether an answer ends as a sentence does ("…the corner.", "How are you?", "…؟"), so a
 * line that quotes it adds no period of its own. */
export function endsSentence(answer: string): boolean {
  return /[.?!…؟]\)?$/.test(answer.trim());
}
