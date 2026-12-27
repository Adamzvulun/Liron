// The Arabic subject's saved state (#38, #39): which script lesson you're on and how close you
// are to passing it. A lesson is passed at 90% in two sessions in a row, the second on a later
// day than the first (Adam, 2026-11-04: spaced, not massed; see docs/game/arabic-script-lessons.md).
import * as z from 'zod/mini';
import { WORD_CHAPTERS } from './core/wordChapters.ts';
import { LESSON_COUNT, LETTERS } from './letters.ts';

export const PASS_SCORE = 0.9;
export const PASSES_NEEDED = 2;

/** How many of your lines each regular at the inn keeps. */
export const TOLD_KEPT = 3;

const Progress = z.object({
  /** The lesson you're working on (all earlier ones are passed). */
  lesson: z.catch(z.number().check(z.int(), z.minimum(1), z.maximum(LESSON_COUNT)), 1),
  /** Sessions in a row at 90% or better in this lesson. */
  streak: z.catch(z.number().check(z.int(), z.minimum(0), z.maximum(PASSES_NEEDED)), 0),
  /** The day (YYYY-MM-DD, local) the streak's first good session was on. */
  passDay: z.catch(z.nullable(z.string()), null),
  /** Letters you've met (their introduction cards), by id. */
  met: z.catch(z.array(z.string()), []),
  /** Every script lesson passed. */
  done: z.catch(z.boolean(), false),
  sessions: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
  /** Passed the Painted Sign (#43): a guest of the house. */
  guest: z.catch(z.boolean(), false),
  /** The coffee corner's phrase set you're on (#45); earlier sets are passed. */
  phraseSet: z.catch(z.number().check(z.int(), z.minimum(1)), 1),
  /** Phrases you've met (deck ids). */
  phrasesMet: z.catch(z.array(z.string()), []),
  /** Read choices for well-known words: recordings, or Latin letters if you prefer them. */
  knownChoices: z.catch(z.enum(['sound', 'latin']), 'sound'),
  /** Letters written from memory on the slate at least once (#174, the Traveler rank). */
  written: z.catch(z.array(z.string()), []),
  /** House ranks you've taken (#174): their rank-up card is seen and their event sent. */
  ranks: z.catch(z.array(z.string()), []),
  /** The finale, The Stranger at the Gate (task 4.2), is passed: Keeper of the Table. */
  finale: z.catch(z.boolean(), false),
  /**
   * Rounds finished at the fountain (listen only) and with the storyteller (read only), so a
   * first visit to each can be a step on the road (docs/game/the-road.md, break 5).
   */
  only: z.catch(
    z.object({
      listen: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
      read: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
    }),
    { listen: 0, read: 0 },
  ),
  /** The word path (#160): your chapter, passes towards it, and the words you've met (deck ids). */
  words: z.catch(
    z.pipe(
      z.object({
        chapter: z.catch(z.number().check(z.int(), z.minimum(1)), 1),
        streak: z.catch(z.number().check(z.int(), z.minimum(0), z.maximum(PASSES_NEEDED)), 0),
        passDay: z.catch(z.nullable(z.string()), null),
        met: z.catch(z.array(z.string()), []),
        /** Every chapter passed: sessions are practice. */
        done: z.catch(z.boolean(), false),
        sessions: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
        /** Grammar cards you've read (#162), e.g. `grammar:no-is`. */
        cards: z.catch(z.array(z.string()), []),
        /** The regulars' trials you've passed (#161), by road chapter number (2–11). */
        trials: z.catch(z.array(z.number().check(z.int())), []),
      }),
      // #779 added chapters after the deck's 113: a path finished there goes on to 114.
      z.transform((w) => (w.done && w.chapter === 113 ? { ...w, done: false, chapter: 114 } : w)),
    ),
    {
      chapter: 1,
      streak: 0,
      passDay: null,
      met: [],
      done: false,
      sessions: 0,
      cards: [],
      trials: [],
    },
  ),
  /** The echo well's ear training (#193): the pairs heard, and right answers in a row on the next. */
  echo: z.catch(
    z.object({
      heard: z.catch(z.array(z.string()), []),
      streak: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
      rounds: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
      /** Sentences shadowed (#194), for the "Echo" achievement. */
      shadowed: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
    }),
    { heard: [], streak: 0, rounds: 0, shadowed: 0 },
  ),
  /**
   * Chats with the regulars at the inn (E17, ADR 0038): the name they know you by, the last 3
   * things you said to each (by road chapter number), and how many chats you've had.
   */
  chat: z.catch(
    z.object({
      name: z.catch(z.string().check(z.maxLength(24)), ''),
      told: z.catch(
        z.record(
          z.string(),
          z.array(z.string().check(z.maxLength(160))).check(z.maxLength(TOLD_KEPT)),
        ),
        {},
      ),
      chats: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
      /** The most of your lines in one chat (the house's ranks, 2026-11-15). */
      best: z.catch(z.number().check(z.int(), z.minimum(0), z.maximum(99)), 0),
      /** Chats with each regular, by road chapter number: their reputation (E17). */
      met: z.catch(z.record(z.string(), z.number().check(z.int(), z.minimum(0))), {}),
      /** You type in Hebrew letters, read as Arabic (E17). `null`: never chosen (see `typesHebrew`). */
      hebrew: z.catch(z.nullable(z.boolean()), null),
      /** The Coach's tips you keep, newest last, each a spaced-repetition item (`tip:…`). */
      tips: z.catch(
        z
          .array(
            z.object({
              id: z.string().check(z.maxLength(40)),
              said: z.string().check(z.maxLength(160)),
              better: z.string().check(z.maxLength(160)),
              why: z.string().check(z.maxLength(140)),
            }),
          )
          .check(z.maxLength(30)),
        [],
      ),
    }),
    { name: '', told: {}, chats: 0, best: 0, met: {}, hebrew: null, tips: [] },
  ),
  /** *Spell it* rounds passed at 80% or better (docs/game/arabic-spelling.md, EARS 6). */
  spelled: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
  /**
   * How much was counted as known when the player was placed (#1550): letter lessons first,
   * then word chapters. 0 = never placed. Sessions and trials never change it.
   */
  placed: z.catch(
    z.number().check(z.int(), z.minimum(0), z.maximum(LESSON_COUNT + WORD_CHAPTERS.length - 1)),
    0,
  ),
  /** A placed player went back with the singer’s corner open: it stays. */
  songKept: z.optional(z.catch(z.boolean(), false)),
  /** Set by being placed, and kept on the way back: the trial events stay sent again. */
  wasPlaced: z.optional(z.catch(z.boolean(), false)),
});
export type ArabicProgress = z.infer<typeof Progress>;

export const NEW_PROGRESS: ArabicProgress = {
  lesson: 1,
  streak: 0,
  passDay: null,
  met: [],
  done: false,
  sessions: 0,
  guest: false,
  phraseSet: 1,
  phrasesMet: [],
  knownChoices: 'sound',
  written: [],
  ranks: [],
  finale: false,
  only: { listen: 0, read: 0 },
  words: {
    chapter: 1,
    streak: 0,
    passDay: null,
    met: [],
    done: false,
    sessions: 0,
    cards: [],
    trials: [],
  },
  echo: { heard: [], streak: 0, rounds: 0, shadowed: 0 },
  chat: { name: '', told: {}, chats: 0, best: 0, met: {}, hebrew: null, tips: [] },
  spelled: 0,
  placed: 0,
};

/**
 * Nothing done anywhere in the inn: only such a player is offered the entrance test (#1551).
 * Settings (Latin choices, typing in Hebrew) and what going back keeps are not play.
 */
export function notBegun(p: ArabicProgress): boolean {
  const { words, only, echo, chat } = p;
  return ![
    p.placed,
    p.lesson > 1,
    p.streak,
    p.done,
    p.sessions,
    p.guest,
    p.phraseSet > 1,
    p.finale,
    p.spelled,
    p.met.length,
    p.phrasesMet.length,
    p.written.length,
    p.ranks.length,
    only.listen,
    only.read,
    words.chapter > 1,
    words.streak,
    words.done,
    words.sessions,
    words.met.length,
    words.cards.length,
    words.trials.length,
    echo.heard.length,
    echo.streak,
    echo.rounds,
    echo.shadowed,
    chat.chats,
    chat.best,
    chat.tips.length,
    Object.keys(chat.told).length,
    Object.keys(chat.met).length,
  ].some(Boolean);
}

/** Reads saved state forgivingly: anything missing or odd falls back to a fresh start. */
export function parseProgress(state: unknown): ArabicProgress {
  const parsed = Progress.safeParse(state ?? {});
  return parsed.success ? parsed.data : NEW_PROGRESS;
}

/** Today in the browser's time zone, as YYYY-MM-DD. */
export function localDay(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * After a session: count a pass, and move on after two in a row on different days. A second
 * good session on the same day keeps the first one counted but doesn't pass (`sameDay`).
 */
export function applySession(
  p: ArabicProgress,
  score: number,
  met: readonly string[],
  day: string = localDay(),
  /** False when too much was skipped: the session is kept, the pass stays as it was. */
  counts = true,
): { next: ArabicProgress; passed: boolean; sameDay: boolean } {
  if (!counts) {
    const next = { ...p, met: [...new Set([...p.met, ...met])], sessions: p.sessions + 1 };
    return { next, passed: false, sameDay: false };
  }
  const good = score >= PASS_SCORE;
  const sameDay = good && p.streak > 0 && p.passDay === day;
  // Kept at most PASSES_NEEDED, as the saved state holds it: more is reset to 0 on loading.
  const streak = !good ? 0 : sameDay ? p.streak : Math.min(PASSES_NEEDED, p.streak + 1);
  // After the last lesson, sessions are practice: no second pass (or bonus) for it.
  const passed = !p.done && streak >= PASSES_NEEDED;
  const last = p.lesson >= LESSON_COUNT;
  return {
    passed,
    sameDay: sameDay && !p.done,
    next: {
      ...p,
      lesson: passed && !last ? p.lesson + 1 : p.lesson,
      streak: passed ? 0 : streak,
      passDay: passed || !good ? null : streak === 1 && !sameDay ? day : p.passDay,
      met: [...new Set([...p.met, ...met])],
      done: p.done || (passed && last),
      sessions: p.sessions + 1,
    },
  };
}

/**
 * A question whose recording couldn't play may be skipped (#1373). A round with fewer than half
 * of its questions answered doesn't move a pass either way.
 */
export const enoughAnswered = (answered: number, asked: number) => answered * 2 >= asked;

/** A listen-only or read-only round: it counts for its road step only when enough was answered. */
export const applyOnly = (p: ArabicProgress, only: 'listen' | 'read', counts: boolean) => ({
  ...p,
  sessions: p.sessions + 1,
  only: { ...p.only, [only]: p.only[only] + (counts ? 1 : 0) },
});

/** After the Painted Sign: passing makes you a guest (once; trying again later is practice). */
export function applyTrial(
  p: ArabicProgress,
  score: number,
  accuracy: number,
): { next: ArabicProgress; passed: boolean } {
  const passed = !p.guest && score >= accuracy;
  // For a placed player every letter is written down as met, so going back takes none away.
  const met =
    passed && p.placed > 0 ? [...new Set([...p.met, ...LETTERS.map((l) => l.id)])] : p.met;
  return { passed, next: { ...p, met, guest: p.guest || passed, sessions: p.sessions + 1 } };
}

/**
 * A regular's trial (#161): 30 of their chapter's words at 90% or better. Passing is kept by
 * the road chapter's number, once; it doesn't move the word path, which has its own gate.
 */
export function applyWordTrial(
  p: ArabicProgress,
  road: number,
  score: number,
  accuracy: number,
): { next: ArabicProgress; passed: boolean } {
  const passed = !p.words.trials.includes(road) && score >= accuracy;
  // A placed player never met the chapter’s words one by one: the trial counts them. Anyone
  // else passed the chapter first, which needs every one of them.
  const words =
    passed && p.placed > 0 ? (WORD_CHAPTERS[road - 2]?.words ?? []).map((w) => w.deck) : [];
  return {
    passed,
    next: {
      ...p,
      sessions: p.sessions + 1,
      words: {
        ...p.words,
        sessions: p.words.sessions + 1,
        met: [...new Set([...p.words.met, ...words])],
        trials: passed ? [...p.words.trials, road] : p.words.trials,
      },
    },
  };
}

/**
 * The word path, and the inn’s chat with it, opens once you're a guest: every letter is yours
 * (#160). Also for a player placed past the letters (#1550), and once a word session was
 * finished there, so going back takes nothing away.
 */
export const wordsOpen = (p: ArabicProgress) =>
  p.guest || p.placed >= LESSON_COUNT || p.words.sessions > 0;

/**
 * The letters that open what met letters open (the slate, spelling, the fountain, the
 * storyteller): those met, and for a placed player those of the lessons counted as known.
 */
export const metIds = (p: ArabicProgress): readonly string[] =>
  p.placed > 0
    ? [...new Set([...p.met, ...LETTERS.filter((l) => l.lesson <= p.placed).map((l) => l.id)])]
    : p.met;

/** The singer's corner (15.4) opens once chapter 5 of the Long Road In is passed: its trial. */
export const SONG_CHAPTER = 5;
export const songOpen = (p: ArabicProgress) =>
  p.words.trials.includes(SONG_CHAPTER) ||
  // Road chapter n is word chapter n - 1.
  p.placed >= LESSON_COUNT + SONG_CHAPTER - 1 ||
  p.songKept === true;

/**
 * Places a player who already knows `known` letter lessons, then word chapters (#1550). Saves
 * nothing and pays nothing. The last word chapter is never skipped: it is the proof.
 */
export function place(p: ArabicProgress, known: number): ArabicProgress {
  const n = Math.max(0, Math.min(Math.floor(known) || 0, LESSON_COUNT + WORD_CHAPTERS.length - 1));
  return {
    ...p,
    lesson: Math.min(n + 1, LESSON_COUNT),
    done: n >= LESSON_COUNT,
    placed: n,
    ...(n > 0 && { wasPlaced: true }),
    words: { ...p.words, chapter: Math.max(1, n - LESSON_COUNT + 1) },
  };
}

/** The way back: lesson 1 and word chapter 1. Everything earned stays. */
export const startOver = (p: ArabicProgress): ArabicProgress => ({
  ...p,
  lesson: 1,
  done: false,
  streak: 0,
  passDay: null,
  placed: 0,
  ...(p.placed > 0 && { wasPlaced: true }),
  ...(songOpen(p) && { songKept: true }),
  words: { ...p.words, chapter: 1, streak: 0, passDay: null, done: false },
});

/**
 * The road chapters whose trials the player was placed past and hasn't passed, in order: 1 is
 * the Painted Sign, then the regulars’ (road chapter n is word chapter n - 1).
 */
export function skippedTrials(p: ArabicProgress): number[] {
  if (p.placed < LESSON_COUNT) return [];
  const passed = new Set(p.words.trials);
  const regulars = Array.from({ length: p.placed - LESSON_COUNT }, (_, i) => i + 2);
  return [...(p.guest ? [] : [1]), ...regulars.filter((n) => !passed.has(n))];
}

/**
 * After a word session: the same gate as the letters, 90% in two sessions in a row, the second
 * on a later day, and every word of the chapter met (`allMet`). Passing moves you to the next
 * chapter (`chapters` is how many there are).
 */
export function applyWordSession(
  p: ArabicProgress,
  score: number,
  met: readonly string[],
  chapters: number,
  day: string = localDay(),
  allMet = true,
  counts = true,
): { next: ArabicProgress; passed: boolean; sameDay: boolean } {
  const w = p.words;
  if (!counts) {
    const words = { ...w, met: [...new Set([...w.met, ...met])] };
    return { next: { ...p, sessions: p.sessions + 1, words }, passed: false, sameDay: false };
  }
  const good = score >= PASS_SCORE;
  const sameDay = good && w.streak > 0 && w.passDay === day;
  const streak = !good ? 0 : sameDay ? w.streak : Math.min(PASSES_NEEDED, w.streak + 1);
  const passed = !w.done && allMet && streak >= PASSES_NEEDED;
  const last = w.chapter >= chapters;
  return {
    passed,
    sameDay: sameDay && !w.done,
    next: {
      ...p,
      sessions: p.sessions + 1,
      words: {
        ...w,
        chapter: passed && !last ? w.chapter + 1 : w.chapter,
        streak: passed ? 0 : streak,
        passDay: passed || !good ? null : streak === 1 && !sameDay ? day : w.passDay,
        met: [...new Set([...w.met, ...met])],
        done: w.done || (passed && last),
        sessions: w.sessions + 1,
      },
    },
  };
}
