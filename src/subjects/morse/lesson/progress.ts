// What the Signal Tower remembers about your Koch lessons (#31), and what a finished run does
// to it. Saved as the Morse subject's state (ADR 0019); the platform never looks inside.

import * as z from 'zod/mini';
import { gradeFrom } from '../../../core/srs/grades.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { MORSE_CHARS } from '../code.ts';
import { radioSchema } from '../qso/radio.ts';
import { CHAPTERS, type Chapter } from '../questline.ts';
import { passesGate, nextEffectiveWpm, type RunScore } from './score.ts';

/** The speeds the Signal Tower's dial offers (docs/game/morse-speed.md). Above 20 is the ladder's. */
export const SPEEDS = [18, 20, 22, 25, 28, 30] as const;
export const START_CHAR_WPM = 20;
/** Rungs with an event of their own: the title at 25 and the gear at 30. */
const RUNG_EVENTS: Record<number, string> = { 25: 'ladder-25', 30: 'trial-ladder-30' };
export const START_EFF_WPM = 6;
/** Away this long, and the first run is a warm-up that can't unlock anything. */
export const WARMUP_AFTER_MS = 24 * 60 * 60 * 1000;
const KOCH = MORSE_CHARS.map((c) => c.char);

const progressSchema = z.object({
  /** How many characters are unlocked, in Koch order (2 = K and M). */
  unlocked: z.catch(z.number().check(z.int(), z.minimum(2), z.maximum(KOCH.length)), 2),
  effWpm: z.catch(z.number().check(z.minimum(5), z.maximum(35)), START_EFF_WPM),
  /** Character speed the ladder has earned (18 to 35); an old save reads as 20. */
  charWpm: z.catch(z.number().check(z.int(), z.minimum(18), z.maximum(35)), START_CHAR_WPM),
  /** A speed the player chose on the tower's dial, which beats `charWpm`; null is automatic. */
  override: z.catch(z.nullable(z.number().check(z.int(), z.minimum(18), z.maximum(30))), null),
  /** Speed-ladder rungs opened (22, 25, 28, 30, 35 wpm), by ladder.ts. */
  rungs: z.catch(z.array(z.number().check(z.int(), z.minimum(22), z.maximum(35))), []),
  /** The days (YYYY-MM-DD) of copy runs that count toward the next rung, since the last one opened. */
  ladderDays: z.catch(
    z.array(z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/))).check(z.maxLength(2)),
    [],
  ),
  /**
   * How many letters, in the course's order, were counted as known when the player was placed
   * (#1548); 0 = never placed. A fact about the start: runs and trials never change it.
   */
  placed: z.catch(z.number().check(z.int(), z.minimum(0), z.maximum(KOCH.length)), 0),
  /** Accuracy of the latest runs since the last unlock (0 to 1). */
  recent: z.catch(z.array(z.number().check(z.minimum(0), z.maximum(1))).check(z.maxLength(20)), []),
  /** Characters whose introduction you've done. */
  met: z.catch(z.array(z.string()), []),
  /** Each character's accuracy, smoothed over runs (0 to 1). */
  accuracy: z.catch(z.record(z.string(), z.number().check(z.minimum(0), z.maximum(1))), {}),
  lastRunAt: z.catch(z.nullable(z.string()), null),
  runs: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
  /** Questline chapters whose trial is passed (#34). */
  trials: z.catch(z.array(z.number().check(z.int(), z.positive())), []),
  /** Guild ranks you've taken (#174): their rank-up card is seen and their event sent. */
  ranks: z.catch(z.array(z.string()), []),
  /** Rank trials passed (E13): `lamp-signal` (#175), `night-watch` (#179), later `far-station`. */
  rankTrials: z.catch(z.array(z.string()), []),
  /** Prosigns copied right in the Codebook (#178), by id (`prosign:ar`): the Operator learns all. */
  prosigns: z.catch(z.array(z.string()), []),
  /** Instant Recognition (#32): personal best, rounds played, each letter's reaction time. */
  recognition: z.catch(
    z.object({
      best: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
      rounds: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
      avgMs: z.catch(z.record(z.string(), z.number().check(z.minimum(0))), {}),
    }),
    { best: 0, rounds: 0, avgMs: {} },
  ),
  /**
   * Sending drills (#36): how many, your dit length (your keying speed) from the last one, and
   * the shortest dit of any drill, which the ranks read (a slow drill later doesn't undo it;
   * saved since 2026-11-15, so older progress falls back to the last dit).
   */
  sending: z.catch(
    z.object({
      drills: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
      ditMs: z.catch(z.nullable(z.number().check(z.minimum(20), z.maximum(400))), null),
      fastest: z.catch(z.optional(z.number().check(z.minimum(20), z.maximum(400))), undefined),
    }),
    { drills: 0, ditMs: null },
  ),
  /** The word drill (#154): rounds played, and the most words copied right in one round. */
  words: z.catch(
    z.object({
      rounds: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
      best: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
    }),
    { rounds: 0, best: 0 },
  ),
  /** The callsign rush (#156): runs, best score, and the fastest call copied right. */
  rush: z.catch(
    z.object({
      runs: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
      best: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
      topWpm: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
    }),
    { runs: 0, best: 0, topWpm: 0 },
  ),
  /** The Radio Room on the air (E16): your station and the logbook. */
  radio: radioSchema,
});

export type MorseProgress = z.infer<typeof progressSchema>;

export const NEW_PROGRESS: MorseProgress = progressSchema.parse({});

/** Reads saved state forgivingly: anything missing or broken falls back to a fresh start. */
/** The shortest dit of any sending drill (the last one's, in older progress); null before one. */
export const fastestDit = (p: MorseProgress): number | null => p.sending.fastest ?? p.sending.ditMs;

export function parseProgress(raw: unknown): MorseProgress {
  const parsed = progressSchema.safeParse(raw ?? {});
  if (!parsed.success) return NEW_PROGRESS;
  const p = parsed.data;
  // A page of 2.5.0 drops `placed` when it saves (#1660). Nobody passes a chapter’s gate without
  // its trial, so a chapter behind the open letters with none was placed past.
  const placed = p.unlocked - 1;
  return !p.placed && skippedTrials({ ...p, placed }).length ? { ...p, placed } : p;
}

/** The fastest speed the dial may offer: 20, or the highest rung opened. */
export const topSpeed = (p: MorseProgress) => Math.max(START_CHAR_WPM, ...p.rungs);

/** The character speed everything plays at: the override, else the automatic speed, never past the ladder. */
export const charWpmOf = (p: MorseProgress) => Math.min(p.override ?? p.charWpm, topSpeed(p));

/** The fastest overall speed for the letters open (#1547); with all of them, only the letters' own. */
export function ceilingFor(unlocked: number): number {
  if (unlocked >= KOCH.length) return Infinity;
  if (unlocked <= 8) return 8;
  if (unlocked <= 16) return 10;
  if (unlocked <= 24) return 12;
  if (unlocked <= 32) return 15;
  return 18;
}

/** The speed to play at: character speed as set, Farnsworth spacing automatic below it. */
export const speedOf = (p: MorseProgress) => ({
  charWpm: charWpmOf(p),
  effWpm: Math.min(p.effWpm, charWpmOf(p), ceilingFor(p.unlocked)),
});

/** The speed to save after a run: one step from the speed played, under the ceiling by then. */
const speedAfter = (p: MorseProgress, accuracy: number, unlocked: number) =>
  Math.min(ceilingFor(unlocked), nextEffectiveWpm(speedOf(p).effWpm, accuracy, charWpmOf(p)));

export const unlockedChars = (p: MorseProgress) => KOCH.slice(0, p.unlocked);
/** The newest character, if it's new to the runs (not in lesson 1, where both are new). */
export const newestChar = (p: MorseProgress) => (p.unlocked > 2 ? KOCH[p.unlocked - 1] : undefined);
export const nextChar = (p: MorseProgress) => KOCH[p.unlocked];
/** Characters still to meet before the runs start. */
export const toMeet = (p: MorseProgress) =>
  unlockedChars(p).filter(
    (c, i) => (p.unlocked === 2 || i === p.unlocked - 1) && !p.met.includes(c),
  );

export function isWarmup(p: MorseProgress, now: Date): boolean {
  if (!p.lastRunAt || p.unlocked === 2) return false;
  return now.getTime() - new Date(p.lastRunAt).getTime() >= WARMUP_AFTER_MS;
}

/**
 * How often each character comes up: weak ones (low smoothed accuracy) and ones due in spaced
 * repetition more, never less than a fifth of normal (build.ts floors it).
 */
export function weightsFor(p: MorseProgress, due: ReadonlySet<string>): Map<string, number> {
  return new Map(
    unlockedChars(p).map((c) => [c, 1 + 2 * (1 - (p.accuracy[c] ?? 0.8)) + (due.has(c) ? 1 : 0)]),
  );
}

/**
 * The trial waiting at the end of a chapter (#34): every lamp of the chapter is lit, the next
 * character would start the next chapter, and the trial isn't passed yet. It holds the gate.
 */
export function pendingTrial(p: MorseProgress): Chapter | undefined {
  let end = 0;
  for (const chapter of CHAPTERS) {
    end += chapter.letters.length;
    if (p.unlocked === end && !p.trials.includes(chapter.number)) return chapter;
  }
  return undefined;
}

/** Morse isn't begun: only such a player is offered the entrance test (#1549). */
export const notBegun = (p: MorseProgress) =>
  p.unlocked === 2 && !p.placed && !p.runs && !p.trials.length;

/** Starts a player who knows the first `known` letters at the lesson after them. Saves nothing. */
export function place(p: MorseProgress, known: number): MorseProgress {
  if (known < 2) return { ...p, unlocked: 2, placed: 0 };
  return {
    ...p,
    unlocked: Math.min(KOCH.length, known + 1),
    placed: Math.min(KOCH.length, known),
  };
}

/** The way back to lesson 1. Everything earned stays. */
export const startOver = (p: MorseProgress): MorseProgress => ({
  ...p,
  unlocked: 2,
  placed: 0,
  recent: [],
});

/**
 * The trials of the chapters the player was placed past and hasn't passed, in order. Never the
 * last chapter's: that one waits at the gate even for someone who knows every letter.
 */
export function skippedTrials(p: MorseProgress): Chapter[] {
  let end = 0;
  return CHAPTERS.slice(0, -1).filter((chapter) => {
    end += chapter.letters.length;
    return end <= p.placed && !p.trials.includes(chapter.number);
  });
}

/** XP for a run: about 10 a minute (docs/game/economy.md), plus 10 for lighting a lamp. */
export const xpFor = (score: RunScore, unlockedNow: boolean) =>
  Math.round(score.right / 5) + (unlockedNow ? 10 : 0);

/** The state after a run. Warm-up runs adjust speed and accuracy but never count to the gate. */
export function applyRun(
  p: MorseProgress,
  score: RunScore,
  at: Date,
  warmup = false,
): { next: MorseProgress; unlockedNow: boolean } {
  const accuracy = { ...p.accuracy };
  for (const [c, t] of score.byChar) {
    const run = t.right / t.played;
    accuracy[c] = c in accuracy ? 0.6 * (accuracy[c] ?? run) + 0.4 * run : run;
  }
  const recent = warmup ? p.recent : [...p.recent, score.accuracy].slice(-20);
  const unlockedNow = !warmup && passesGate(recent) && p.unlocked < KOCH.length && !pendingTrial(p);
  const unlocked = unlockedNow ? p.unlocked + 1 : p.unlocked;
  return {
    unlockedNow,
    next: {
      ...p,
      unlocked,
      effWpm: speedAfter(p, score.accuracy, unlocked),
      recent: unlockedNow ? [] : recent,
      accuracy,
      lastRunAt: at.toISOString(),
      runs: p.runs + 1,
    },
  };
}

/** A trial run: at the chapter's accuracy over its full length, the gate opens. */
export function applyTrial(
  p: MorseProgress,
  chapter: Chapter,
  score: RunScore,
  at: Date,
): { next: MorseProgress; passed: boolean } {
  // Speed and accuracy move as for any run; the gate's run history is left alone.
  const { next } = applyRun(p, score, at, true);
  const passed = score.played >= chapter.trial.chars && score.accuracy >= chapter.trial.accuracy;
  if (!passed) return { next, passed };
  const trials = [...p.trials, chapter.number];
  // A skipped trial, behind the player: it moves neither the lesson nor the gate's run history.
  if (pendingTrial(p)?.number !== chapter.number) return { passed, next: { ...next, trials } };
  const unlocked = Math.min(KOCH.length, p.unlocked + 1);
  return {
    passed,
    next: {
      ...next,
      trials,
      unlocked,
      effWpm: speedAfter(p, score.accuracy, unlocked),
      recent: [],
    },
  };
}

/**
 * Reports a finished run to the platform: saved state, spaced repetition and the receive rating
 * for each character, XP, and practice time. One request at a time, so the learner's rating
 * updates in order. Every trial passed so far goes with it as `trial-<chapter>`, for the gear and
 * chests it earns (ADR 0033); the database counts each once a day and gives them once.
 */
export async function reportRun(
  api: SubjectApi,
  next: MorseProgress,
  score: RunScore,
  unlockedNow: boolean,
  seconds: number,
  at = new Date(),
  /** A passed trial's XP, paid in the same save so it can't be lost apart from it. */
  bonusXp = 0,
): Promise<void> {
  const chars = [...score.byChar].map(([c, t]) => ({ itemId: `char:${c}`, t }));
  await api.saveSession({
    state: next,
    reviews: chars.map(({ itemId, t }) => ({ itemId, grade: gradeFrom(t.right, t.played) })),
    results: chars.map(({ itemId, t }) => ({
      skill: 'receive',
      itemId,
      score: t.right / t.played,
    })),
    xp: xpFor(score, unlockedNow) + bonusXp,
    minutes: seconds / 60,
    // Daily contracts (ADR 0032): a run, and a run at 90%.
    events: [
      { kind: 'run' },
      ...(score.accuracy >= 0.9 ? [{ kind: 'run-90' }] : []),
      ...next.trials.map((n) => ({ kind: `trial-${n}` })),
      // The rungs opened (#508), resent every time like the trials so a failed save never sticks
      // the chain; the database gives the title at 25 and the gear at 30 from their own kinds.
      ...(next.rungs.length ? [{ kind: 'ladder-rung' }] : []),
      ...next.rungs.flatMap((r) => (RUNG_EVENTS[r] ? [{ kind: RUNG_EVENTS[r] }] : [])),
    ],
    at,
  });
}

/** The lesson’s speeds, in words a newcomer has. */
export const speedWords = (s: { charWpm: number; effWpm: number }) =>
  `Letters at ${s.charWpm} words per minute · ${s.effWpm} overall`;
