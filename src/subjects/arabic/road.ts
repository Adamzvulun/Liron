// The Long Road In as a road (docs/game/the-road.md §5): every lesson, station, trial and rank
// of the Caravanserai as one ordered list of steps, each with a check on the saved progress.
// The words are content (content/arabic/road.json, and the milestones and regulars of
// questline.json); the checks are here. Loaded lazily by index.ts, so the square stays small.
import * as z from 'zod/mini';
import pack from '../../../content/arabic/road.json' with { type: 'json' };
import {
  answer,
  HALL_DOOR,
  inSentence,
  seedTo,
  stationOfDay,
  walk,
  withIntros,
  type Meanwhile,
  type RoadAnswer,
  type RoadChapter,
  type RoadContext,
  type RoadRules,
  type RoadStep,
  type WaitReason,
} from '../../core/road/road.ts';
import { heldRanks } from '../../core/ranks/ranks.ts';
import { MAX_LINES, LINES_FOR_XP, OLD_FRIEND_CHATS } from './chat/limits.ts';
import { WORD_CHAPTERS } from './core/wordChapters.ts';
import { hearOpen } from './echo/hear.ts';
import { PAIRS } from './echo/pairs.ts';
import { LESSON_COUNT, LESSONS, LETTERS } from './letters.ts';
import {
  metIds,
  NEW_PROGRESS,
  parseProgress,
  skippedTrials,
  wordsOpen,
  type ArabicProgress,
} from './progress.ts';
import { CHAPTER, REGULARS } from './questline.ts';
import {
  ARABIC_RANKS,
  arabicStanding,
  FRIEND_CHATS,
  FRIEND_WORDS,
  LOCAL_WORDS,
  SLATE_IDS,
  STORY_FRIENDS,
} from './ranks.ts';
import { FINALE_STORY, finaleOpen, finalePassed } from './finale/stranger.ts';

/** The courtyard's doors a step may open (Courtyard.tsx's `CourtyardDoor`, and the hall itself). */
export const ARABIC_DOORS = [
  'lesson',
  'listen',
  'read',
  'write',
  'phrases',
  'words',
  'trial',
  'regular',
  'echo',
  'chat',
  'song',
  'gate',
  HALL_DOOR,
] as const;

const StepData = z.object({
  chapter: z.number().check(z.int(), z.positive()),
  kind: z.enum(['lesson', 'visit', 'practice', 'trial', 'rank', 'finale']),
  door: z.enum(ARABIC_DOORS),
  title: z.string().check(z.minLength(1)),
  invite: z.string().check(z.minLength(1)),
  beat: z.optional(z.string()),
  needs: z.optional(z.enum(['partner', 'deck'])),
});
const LessonData = z.object({ lesson: z.number().check(z.int(), z.positive()) });
const RangeData = z.object({
  from: z.number().check(z.int(), z.minimum(2)),
  to: z.number().check(z.int(), z.minimum(2)),
});

type P = ArabicProgress;
interface Check {
  done: (p: P) => boolean;
  open: (p: P) => boolean;
  /** The smallest new progress that finishes the step, never lowering anything (admin seeding). */
  complete: (p: P) => P;
  /** The phrase set or sound pair the step is about, from 1: what playing it again opens. */
  set?: number;
  pair?: number;
  /** The step can't be finished today (a second pass needs a later day). */
  tomorrow?: (p: P, today: string) => boolean;
}

const slug = (id: string) => id.replace(/^road:/, '');
const always = () => true;
const guest = (p: P) => p.guest;
const lettersTo = (n: number) => LETTERS.filter((l) => l.lesson <= n).map((l) => l.id);
const lessonPassed = (n: number) => (p: P) => p.done || p.lesson > n;
/** The slate's letters of lessons 1 to `n`: single letters only, as the slate teaches them. */
const slateLetters = (n: number) =>
  LETTERS.filter((l) => l.lesson <= n && SLATE_IDS.includes(l.id)).map((l) => l.id);
// Admin seeding: each helper returns NEW progress and only raises values or unions lists.
const union = <T>(a: readonly T[], b: readonly T[]) => [...new Set([...a, ...b])];
const withChat = (c: Partial<P['chat']>) => (p: P) => ({ ...p, chat: { ...p.chat, ...c } });
const chatAtLeast = (k: 'chats' | 'best', n: number) => (p: P) =>
  withChat({ [k]: Math.max(p.chat[k], n) })(p);
/** The deck ids of word chapters 1 to `n`, in path order. */
const deckIds = (n: number) => WORD_CHAPTERS.slice(0, n).flatMap((c) => c.words.map((w) => w.deck));
/** The first `n` real words of the path, met (the finale's page and each pass read real ids). */
const withMetWords = (n: number) => (p: P) => ({
  ...p,
  words: { ...p.words, met: union(p.words.met, deckIds(WORD_CHAPTERS.length).slice(0, n)) },
});
const withChapterMet = (wc: number) => (p: P) => ({
  ...p,
  words: { ...p.words, met: union(p.words.met, deckIds(wc)) },
});
const slate = (n: number): Check => ({
  done: (p) => slateLetters(n).every((id) => p.written.includes(id)),
  // The slate offers the letters you've met.
  open: (p) => slateLetters(n).every((id) => metIds(p).includes(id)),
  complete: (p) => ({ ...p, written: union(p.written, slateLetters(n)) }),
});
const phrases = (set: number): Check => ({
  set,
  done: (p) => p.phraseSet > set,
  open: always,
  complete: (p) => ({ ...p, phraseSet: Math.max(p.phraseSet, set + 1) }),
});
const pair = (n: number): Check => {
  const id = PAIRS[n - 1]?.id ?? '';
  return {
    pair: n,
    done: (p) => p.echo.heard.includes(id),
    open: always,
    complete: (p) => ({
      ...p,
      echo: {
        ...p.echo,
        heard: union(
          p.echo.heard,
          PAIRS.slice(0, n).map((x) => x.id),
        ),
      },
    }),
  };
};
const rank = (id: string): Check => ({
  done: (p) => p.ranks.includes(id),
  open: (p) => heldRanks(ARABIC_RANKS, arabicStanding(p)).some((r) => r.id === id),
  complete: (p) => ({ ...p, ranks: union(p.ranks, [id]) }),
});
const metLetters = (p: P) => metIds(p).length > 0;

/** The written steps' checks, by id. Every check only ever goes from false to true. */
export const ARABIC_CHECKS: Record<string, Check> = {
  // The first letters met, not any first session: the coffee corner counts sessions too
  // (review, 2026-11-19). A save from before that, with coffee-corner sessions and no letter
  // met, sees this step undone once: true to what was done, and it stays done from then on.
  'a-few-letters': {
    // What was really met: being placed is not doing this step.
    done: (p) => p.met.length > 0,
    open: always,
    complete: (p) => ({ ...p, sessions: Math.max(p.sessions, 1), met: union(p.met, lettersTo(1)) }),
  },
  'at-the-door': phrases(1),
  'the-slate': slate(1),
  'the-fountain': {
    done: (p) => p.only.listen >= 1,
    open: metLetters,
    complete: (p) => ({ ...p, only: { ...p.only, listen: Math.max(p.only.listen, 1) } }),
  },
  'please-and-thanks': phrases(2),
  'the-storyteller': {
    done: (p) => p.only.read >= 1,
    open: metLetters,
    complete: (p) => ({ ...p, only: { ...p.only, read: Math.max(p.only.read, 1) } }),
  },
  'a-line-of-letters': slate(3),
  counting: phrases(3),
  'the-echo-well': pair(1),
  'a-catch-in-the-throat': pair(2),
  'two-lines-of-letters': slate(6),
  'two-rough-sounds': pair(3),
  'the-whole-slate': slate(LESSONS.length),
  'deeper-still': pair(4),
  'rank-guest': rank('guest'),
  'innkeepers-table': {
    done: (p) => p.words.sessions >= 1,
    open: wordsOpen,
    complete: (p) => ({ ...p, words: { ...p.words, sessions: Math.max(p.words.sessions, 1) } }),
  },
  'sit-with-salim': {
    done: (p) => p.chat.chats >= 1,
    open: wordsOpen,
    complete: chatAtLeast('chats', 1),
  },
  questions: phrases(4),
  'at-the-shop': phrases(5),
  'the-heavy-s': pair(5),
  'getting-to-know-you': phrases(6),
  'the-heavy-d': pair(6),
  'at-the-coffee-corner': phrases(7),
  'the-heavy-t': pair(7),
  'which-way': phrases(8),
  'three-ways-to-say-it': pair(8),
  'today-and-tomorrow': phrases(9),
  'in-hassans-voice': {
    done: (p) => p.echo.shadowed >= 5,
    open: always,
    complete: (p) => ({ ...p, echo: { ...p.echo, shadowed: Math.max(p.echo.shadowed, 5) } }),
  },
  'rank-traveler': rank('traveler'),
  'three-lines': {
    done: (p) => p.chat.best >= LINES_FOR_XP,
    open: wordsOpen,
    complete: chatAtLeast('best', LINES_FOR_XP),
  },
  'rank-neighbor': rank('neighbor'),
  'a-thousand-words': {
    done: (p) => p.words.met.length >= FRIEND_WORDS,
    open: wordsOpen,
    complete: withMetWords(FRIEND_WORDS),
  },
  'twenty-evenings': {
    done: (p) => p.chat.chats >= FRIEND_CHATS,
    open: wordsOpen,
    complete: chatAtLeast('chats', FRIEND_CHATS),
  },
  'rank-friend': rank('friend'),
  'two-thousand-words': {
    done: (p) => p.words.met.length >= LOCAL_WORDS,
    open: wordsOpen,
    complete: withMetWords(LOCAL_WORDS),
  },
  'a-whole-evening': {
    done: (p) => p.chat.best >= MAX_LINES,
    open: wordsOpen,
    complete: chatAtLeast('best', MAX_LINES),
  },
  'rank-local': rank('local'),
  'five-old-friends': {
    done: (p) =>
      Object.values(p.chat.met).filter((n) => n >= OLD_FRIEND_CHATS).length >= STORY_FRIENDS,
    open: wordsOpen,
    complete: (p) =>
      withChat({
        met: {
          ...p.chat.met,
          // The first regulars, by road chapter number, each an old friend.
          ...Object.fromEntries(
            REGULARS.slice(0, STORY_FRIENDS).map((r) => [
              r.number,
              Math.max(p.chat.met[r.number] ?? 0, OLD_FRIEND_CHATS),
            ]),
          ),
        },
      })(p),
  },
  'rank-storyteller': rank('storyteller'),
  'stranger-at-the-gate': {
    done: finalePassed,
    open: finaleOpen,
    complete: (p) => ({ ...p, finale: true }),
  },
};

/** The Long Road In's last chapter, after the last regular's (the finale stays at the end as regulars are added, #815). */
export const FINALE_CHAPTER = (REGULARS[REGULARS.length - 1]?.number ?? 114) + 1;

type Built = RoadStep & Check;

function build(): { steps: Built[]; chapters: RoadChapter[] } {
  const steps: Built[] = [];
  const chapters: RoadChapter[] = [
    { number: CHAPTER.number, title: CHAPTER.title, intro: CHAPTER.intro, outro: CHAPTER.outro },
    ...REGULARS.map((r) => ({ number: r.number, title: r.title, intro: r.intro, outro: r.outro })),
    // The finale's own chapter (task 4.2): the stranger at the gate.
    {
      number: FINALE_CHAPTER,
      title: FINALE_STORY.title,
      intro: FINALE_STORY.intro,
      outro: FINALE_STORY.epilogue,
    },
  ];
  for (const item of pack.items) {
    if (item.type === 'road-step') {
      const id = slug(item.id);
      const check = ARABIC_CHECKS[id];
      if (!check) throw new Error(`content/arabic/road.json: no check for ${id}`);
      const data = StepData.parse(item.data);
      steps.push({
        id,
        ...data,
        chapter: data.kind === 'finale' ? FINALE_CHAPTER : data.chapter,
        ...check,
      });
    } else if (item.type === 'road-lesson') {
      const { lesson } = LessonData.parse(item.data);
      steps.push({
        id: `lesson:${lesson}`,
        chapter: CHAPTER.number,
        kind: 'lesson',
        door: 'lesson',
        title: `Milestone ${lesson}`,
        invite: `Pass lesson ${lesson} at the scribe’s table.`,
        beat: CHAPTER.milestones[lesson - 1],
        done: lessonPassed(lesson),
        // Passing a lesson moves you to the next, whose letters you then meet.
        complete: (p) =>
          lesson >= LESSONS.length
            ? { ...p, done: true, met: union(p.met, lettersTo(lesson)) }
            : {
                ...p,
                lesson: Math.max(p.lesson, lesson + 1),
                met: union(p.met, lettersTo(lesson + 1)),
              },
        open: (p) => !p.done && p.lesson === lesson,
        tomorrow: (p, today) => p.lesson === lesson && p.streak >= 1 && p.passDay === today,
      });
    } else if (item.type === 'road-trial') {
      steps.push({
        id: 'trial:1',
        chapter: CHAPTER.number,
        kind: 'trial',
        door: 'trial',
        title: `Trial: ${CHAPTER.trial.name}`,
        invite: `Read ${inSentence(CHAPTER.trial.name)}.`,
        beat: CHAPTER.outro,
        done: guest,
        complete: (p) => ({ ...p, guest: true }),
        open: (p) => p.done && !p.guest,
      });
    } else if (item.type === 'road-chapters') {
      const { from, to } = RangeData.parse(item.data);
      for (const r of REGULARS.filter((x) => x.number >= from && x.number <= to)) {
        const wc = r.wordChapter;
        const passed = (p: P) => p.words.done || p.words.chapter > wc;
        steps.push({
          id: `pass:${r.number}`,
          chapter: r.number,
          kind: 'lesson',
          door: 'words',
          needs: 'deck',
          title: r.title,
          invite: `Pass “${WORD_CHAPTERS[wc - 1]?.title ?? ''}” at the innkeeper’s table.`,
          beat: r.milestones[r.milestones.length - 1],
          done: passed,
          // As the last pass does in play (`applyWordSession`): the path ends done on its last chapter.
          // A pass means every word of its chapter, and of those before, was met (allMet).
          complete: (q) => {
            const p = withChapterMet(wc)(q);
            return wc >= WORD_CHAPTERS.length
              ? { ...p, words: { ...p.words, done: true, chapter: Math.max(p.words.chapter, wc) } }
              : { ...p, words: { ...p.words, chapter: Math.max(p.words.chapter, wc + 1) } };
          },
          open: (p) => wordsOpen(p) && !p.words.done && p.words.chapter === wc,
          tomorrow: (p, today) =>
            p.words.chapter === wc && p.words.streak >= 1 && p.words.passDay === today,
        });
        steps.push({
          id: `trial:${r.number}`,
          chapter: r.number,
          kind: 'trial',
          door: 'regular',
          needs: 'deck',
          title: `Trial: ${r.trial.name}`,
          invite: `Face ${inSentence(r.trial.name)}.`,
          beat: r.outro,
          done: (p) => p.words.trials.includes(r.number),
          complete: (p) => ({
            ...p,
            words: { ...p.words, trials: union(p.words.trials, [r.number]) },
          }),
          open: (p) => wordsOpen(p) && passed(p),
        });
      }
    }
  }
  return { steps: withIntros(steps, chapters), chapters };
}

const built = build();
export const ARABIC_ROAD: readonly RoadStep[] = built.steps;
export const ARABIC_ROAD_CHAPTERS: readonly RoadChapter[] = built.chapters;
export const QUESTLINE = CHAPTER.questline;

/**
 * The courtyard's doors that read the Lingualism deck (ADR 0011): the script lessons and their
 * rounds, the Painted Sign, the coffee corner, the echo well, the word path and its trials. The
 * slate, the inn's chats (the deck only adds glosses there), the ranks and the gate don't.
 */
export const DECK_DOORS: ReadonlySet<string> = new Set([
  'lesson',
  'listen',
  'read',
  'trial',
  'phrases',
  'echo',
  'words',
  'regular',
]);

/** Does this step need the deck? */
export const needsDeck = (s: RoadStep) => s.needs === 'deck' || DECK_DOORS.has(s.door);

/**
 * Does the step stand before the first one a placed player was put at (their next letter lesson,
 * or their next word chapter)? False for someone never placed.
 */
function beforeStart(s: RoadStep, p: P): boolean {
  if (!p.placed) return false;
  const first =
    p.placed < LESSON_COUNT ? `lesson:${p.placed + 1}` : `pass:${p.placed - LESSON_COUNT + 2}`;
  return ARABIC_ROAD.indexOf(s) < ARABIC_ROAD.findIndex((x) => x.id === first);
}

/**
 * Counted as done but never done: a lesson or word chapter before the start, or another step
 * there whose own check is still false. The journey must not claim it.
 */
export const arabicSkipped = (s: RoadStep, p: P) =>
  beforeStart(s, p) && (s.kind === 'lesson' || !(s as Built).done(p));

/**
 * A step a placed player can’t go on from by the road alone: a rank (or the finale, which needs
 * the last rank) that waits on something they were put past, or a count of words with no chapter left and skipped trials still to give them.
 */
const heldBack = (s: RoadStep, p: P) =>
  p.placed > 0 &&
  !(s as Built).done(p) &&
  (s.kind === 'rank' || s.kind === 'finale'
    ? !(s as Built).open(p)
    : s.id.endsWith('thousand-words') && p.words.done && skippedTrials(p).length > 0);

/** What the road says of such a step: what is wanted, and where the trials are. */
function earlierLine(p: P, step: RoadStep): string {
  const { next, checks } = arabicStanding(p);
  if (step.kind !== 'rank' && step.kind !== 'finale')
    return 'No word chapter is left: the trials in Your journey count their words.';
  const want = checks.find((c) => !c.done)?.text ?? '';
  const skipped = skippedTrials(p);
  const trial = [CHAPTER, ...REGULARS].some(
    (c) => skipped.includes(c.number) && want.endsWith(c.trial.name.replace(/^the /i, '')),
  );
  const where = trial
    ? ' It’s in Your journey.'
    : skipped.length && want.includes('words')
      ? ' The trials in Your journey count their words.'
      : '';
  return `${next?.name} waits: ${want}.${where}`;
}

export const arabicRules: RoadRules<P> = {
  done: (s, p) => (s as Built).done(p) || beforeStart(s, p),
  // A step held back counts as open, so the road stops at it and says why.
  open: (s, p) => (s as Built).open(p) || heldBack(s, p),
  waiting(s, p, ctx): WaitReason | null {
    if (heldBack(s, p)) return 'earlier';
    // An account without the deck keeps its whole road, and its place on it: the steps that read
    // the deck wait, and say why (ADR 0050 §3).
    if (!ctx.licensee && needsDeck(s)) return 'deck';
    if (s.needs === 'partner' && ctx.partner !== 'ready') return ctx.partner;
    return (s as Built).tomorrow?.(p, ctx.today) ? 'tomorrow' : null;
  },
  complete: (s, p) => (s as Built).complete(p),
};

/**
 * The saved state of a test account standing at step `n` (every step before it done), in the
 * shape `parseProgress` reads; `ARABIC_ROAD.length` finishes the road (#856).
 */
export const arabicSeed = (n: number): unknown =>
  JSON.parse(JSON.stringify(seedTo(ARABIC_ROAD, arabicRules, n, NEW_PROGRESS)));

/** Is this step done? For tests and a hall’s journey. */
export const arabicDone = (step: RoadStep, p: P) => arabicRules.done(step, p);

/** What the compass says when nothing in the courtyard can be done without the deck. */
export const CLOSED_LINE = 'This account can’t read the deck yet: ask whoever invited you.';

const STATION_LINE: Record<string, string> = {
  listen: 'Tonight: the fountain. Which letter did you hear?',
  read: 'Tonight: the storyteller has short words for you to read.',
  write: 'Tonight: the slate. Write the letters from memory.',
  echo: 'Tonight: the echo well. Hear the difference.',
  phrases: 'Tonight: the coffee corner. Keep your phrases warm.',
  words: 'Tonight: the innkeeper’s table. Keep your words fresh.',
  chat: 'Tonight: sit and talk with a regular at the inn.',
};

/**
 * The long evenings (task 4.1): after the finale, the table is never empty; and the words you've
 * met are a number worth keeping.
 */
function evening(door: string, p: P): string | null {
  if (door === 'chat' && p.finale)
    return 'Tonight: the table is never empty. Sit and talk with a regular.';
  if (door === 'echo' && p.finale && hearOpen(p))
    return 'Tonight: the echo well. Hear a whole sentence, then say what it meant.';
  const words = new Set(p.words.met).size;
  if (door === 'words' && words >= 100)
    return `Tonight: the innkeeper’s table. Keep your ${words.toLocaleString('en-US')} words fresh.`;
  return null;
}

function meanwhile(
  p: P,
  ctx: RoadContext,
  steps: readonly RoadStep[],
  position: number,
): Meanwhile {
  if (ctx.due > 0 && ctx.licensee) {
    const n = ctx.due === 1 ? '1 review is' : `${ctx.due} reviews are`;
    const door = wordsOpen(p) ? 'words' : 'lesson';
    return { door, line: `Tonight: ${n} due. Keep what you’ve learned.`, why: 'reviews' };
  }
  // The road waits a day on a word chapter: its regular is at the table.
  const at = steps[position];
  // By name alone: with all the story says of them, the line is too long for the square’s bar.
  const who =
    at?.id.startsWith('pass:') && REGULARS.find((r) => r.number === at.chapter)?.who.split(',')[0];
  if (who && ctx.partner === 'ready') {
    return {
      door: 'chat',
      line: `Tonight: sit with ${who} while the words settle.`,
      why: 'regular',
    };
  }
  // Most of the Caravanserai's contracts are done at doors that read the deck, and the board
  // doesn't say which one waits: without the deck, none is offered.
  if (ctx.contractDoor && ctx.licensee) {
    return {
      door: ctx.contractDoor,
      line: 'Tonight: a contract is waiting at the inn.',
      why: 'contract',
    };
  }
  const open = [
    ...(metLetters(p) ? ['listen', 'read', 'write'] : []),
    'echo',
    'phrases',
    ...(wordsOpen(p) ? ['words'] : []),
    ...(wordsOpen(p) && ctx.partner === 'ready' ? ['chat'] : []),
  ].filter((door) => ctx.licensee || !DECK_DOORS.has(door));
  const door = stationOfDay(open, ctx.today);
  // Only without the deck is nothing open: the courtyard itself says why (ADR 0050 §3).
  if (!door) return { door: HALL_DOOR, line: CLOSED_LINE, why: 'closed' };
  return {
    door,
    line:
      evening(door, p) ??
      STATION_LINE[door] ??
      'Tonight: the scribe’s table. Go over your letters.',
    why: 'station',
  };
}

/** Where a player stands on The Long Road In, and the one thing to do now. */
export function arabicRoad(state: unknown, ctx: RoadContext): RoadAnswer {
  const p = parseProgress(state);
  const w = walk(ARABIC_ROAD, p, arabicRules, ctx);
  const out = answer(QUESTLINE, ARABIC_ROAD, ARABIC_ROAD_CHAPTERS, w, () =>
    meanwhile(p, ctx, ARABIC_ROAD, w.position),
  );
  if (out.waiting?.reason === 'earlier') out.waiting.line = earlierLine(p, out.waiting.step);
  // Placed: what is behind the start was never walked (#1550).
  return p.placed ? { ...out, skipped: true } : out;
}
