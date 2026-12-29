// The Silent Beacon as a road (docs/game/the-road.md §4): every lesson, station, trial and rank
// of the Signal Tower as one ordered list of steps, each with a check on the saved progress.
// The words are content (content/morse/road.json, and the lamps and trials of questline.json);
// the checks are here. Loaded lazily by index.ts, so the square stays small.
import * as z from 'zod/mini';
import pack from '../../../content/morse/road.json' with { type: 'json' };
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
} from '../../core/road/road.ts';
import { heldRanks } from '../../core/ranks/ranks.ts';
import { charLabel, MORSE_CHARS } from './code.ts';
import {
  fastestDit,
  NEW_PROGRESS,
  parseProgress,
  pendingTrial,
  topSpeed,
  unlockedChars,
  type MorseProgress,
} from './lesson/progress.ts';
import { nextRung } from './lesson/ladder.ts';
import { wpmFor } from './send/decoder.ts';
import { stationOf } from './qso/onAir.ts';
import { FAR_ID, farOpen, farPassed } from './qso/farStation.ts';
import { FINALE_ID, finaleOpen, finalePassed } from './qso/fortyWinters.ts';
import { CHAPTERS } from './questline.ts';
import { fastEnough } from './send/decoder.ts';
import { GHOST_DIT_MS, GHOST_WPM, KEYER_DIT_MS, MORSE_RANKS, morseStanding } from './ranks.ts';
import { LAMP_ID, lampOpen, lampPassed } from './send/lampSignal.ts';
import { PROSIGNS } from './words.ts';
import { codebookLocked, wordsOpen } from './words/drill.ts';
import { WATCH_ID, watchOpen, watchPassed } from './words/nightWatch.ts';
import { FIRST_DIGIT, rushOpen } from './words/rush.ts';

/** The hall's doors a step may open (Hall.tsx's `HallDoor`, and the hall itself). */
export const MORSE_DOORS = [
  'koch',
  'recognition',
  'trial',
  'sending',
  'lamp',
  'words',
  'watch',
  'far',
  'radio',
  'beacon',
  HALL_DOOR,
] as const;

const KOCH = MORSE_CHARS.map((c) => c.char);
const ALL = KOCH.length;

const StepData = z.object({
  chapter: z.number().check(z.int(), z.positive()),
  kind: z.enum(['lesson', 'visit', 'practice', 'trial', 'rank', 'finale']),
  door: z.enum(MORSE_DOORS),
  title: z.string().check(z.minLength(1)),
  invite: z.string().check(z.minLength(1)),
  beat: z.optional(z.string()),
});
const LampsData = z.object({
  chapter: z.number().check(z.int(), z.positive()),
  chars: z.array(z.string()),
});
const TrialData = z.object({ chapter: z.number().check(z.int(), z.positive()) });
const ChapterData = z.object({
  number: z.number().check(z.int(), z.positive()),
  title: z.string().check(z.minLength(1)),
  intro: z.optional(z.string()),
  outro: z.optional(z.string()),
});

const slug = (id: string) => id.replace(/^road:/, '');
const fastest = (p: MorseProgress) => fastestDit(p) ?? Infinity;
const drills = (n: number) => (p: MorseProgress) => p.sending.drills >= n;
const contacts = (n: number) => (p: MorseProgress) => p.radio.contacts >= n;
const rank = (id: string) => (p: MorseProgress) => p.ranks.includes(id);
const rankOpen = (id: string) => (p: MorseProgress) =>
  heldRanks(MORSE_RANKS, morseStanding(p)).some((r) => r.id === id);
const always = () => true;
// The smallest new progress that finishes a step (admin seeding): never lowers anything.
const withDrills = (n: number) => (p: MorseProgress) => ({
  ...p,
  sending: { ...p.sending, drills: Math.max(p.sending.drills, n) },
});
const withDit = (ms: number) => (p: MorseProgress) => ({
  ...p,
  sending: { ...p.sending, ditMs: ms, fastest: Math.min(fastest(p), ms) },
});
const withContacts = (n: number) => (p: MorseProgress) => ({
  ...p,
  radio: { ...p.radio, contacts: Math.max(p.radio.contacts, n) },
});
const withRank = (id: string) => (p: MorseProgress) => ({
  ...p,
  ranks: [...new Set([...p.ranks, id])],
});
const withTrial = (id: string) => (p: MorseProgress) => ({
  ...p,
  rankTrials: [...new Set([...p.rankTrials, id])],
});
const withWords = (n: number) => (p: MorseProgress) => ({
  ...p,
  words: { ...p.words, rounds: Math.max(p.words.rounds, n) },
});
const codebook = (p: MorseProgress) => wordsOpen(p);
/** Each challenge round: null when it is open, else what opens it (#1000, #1170). */
export const morseChallenges = (state: unknown) => {
  const p = parseProgress(state);
  const locked = wordsOpen(p) ? null : codebookLocked('in the Signal Tower, ');
  const noDigit = rushOpen(unlockedChars(p)) ? null : `The rush opens with ${FIRST_DIGIT}`;
  return { words: locked, rush: locked ?? noDigit };
};
const rush = (p: MorseProgress) => wordsOpen(p) && rushOpen(unlockedChars(p));
const room = (p: MorseProgress) => farPassed(p);

interface Check {
  done: (p: MorseProgress) => boolean;
  open: (p: MorseProgress) => boolean;
  complete: (p: MorseProgress) => MorseProgress;
}

/** The written steps' checks, by id. Every check only ever goes from false to true. */
export const MORSE_CHECKS: Record<string, Check> = {
  'first-sounds': {
    done: (p) => p.runs >= 1,
    open: always,
    complete: (p) => ({ ...p, runs: Math.max(p.runs, 1) }),
  },
  'warm-key': { done: drills(1), open: always, complete: withDrills(1) },
  'lamp-fades': {
    done: (p) => p.recognition.rounds >= 1,
    open: always,
    complete: (p) => ({
      ...p,
      recognition: { ...p.recognition, rounds: Math.max(p.recognition.rounds, 1) },
    }),
  },
  'logbook-words': { done: (p) => p.words.rounds >= 1, open: codebook, complete: withWords(1) },
  'steadier-hand': { done: drills(4), open: always, complete: withDrills(4) },
  'operators-chair': { done: drills(8), open: always, complete: withDrills(8) },
  'list-of-stations': {
    done: (p) => p.rush.runs >= 1,
    open: rush,
    complete: (p) => ({ ...p, rush: { ...p.rush, runs: Math.max(p.rush.runs, 1) } }),
  },
  'nine-minutes-past': { done: drills(12), open: always, complete: withDrills(12) },
  'one-more-night': { done: drills(16), open: always, complete: withDrills(16) },
  'rank-listener': {
    done: rank('listener'),
    open: rankOpen('listener'),
    complete: withRank('listener'),
  },
  'twenty-messages': { done: drills(20), open: always, complete: withDrills(20) },
  'fifteen-wpm': {
    done: (p) => fastEnough(fastest(p), KEYER_DIT_MS),
    open: always,
    complete: withDit(KEYER_DIT_MS),
  },
  'lamp-signal': { done: lampPassed, open: (p) => lampOpen(p, ALL), complete: withTrial(LAMP_ID) },
  'rank-keyer': { done: rank('keyer'), open: rankOpen('keyer'), complete: withRank('keyer') },
  'four-signs': {
    done: (p) => PROSIGNS.every((s) => p.prosigns.includes(s.id)),
    open: codebook,
    complete: (p) => ({ ...p, prosigns: PROSIGNS.map((s) => s.id) }),
  },
  'far-station': { done: farPassed, open: farOpen, complete: withTrial(FAR_ID) },
  'rank-operator': {
    done: rank('operator'),
    open: rankOpen('operator'),
    complete: withRank('operator'),
  },
  'own-call': {
    done: (p) => stationOf(p.radio) !== null,
    open: room,
    complete: (p) => ({ ...p, radio: { ...p.radio, call: 'W1AW', name: 'TEST', qth: 'HAIFA' } }),
  },
  'first-on-air': { done: contacts(1), open: room, complete: withContacts(1) },
  'words-by-ear': { done: (p) => p.words.rounds >= 10, open: codebook, complete: withWords(10) },
  'night-watch': {
    done: watchPassed,
    open: (p) => wordsOpen(p) && watchOpen(p, ALL),
    complete: withTrial(WATCH_ID),
  },
  'rank-telegraphist': {
    done: rank('telegraphist'),
    open: rankOpen('telegraphist'),
    complete: withRank('telegraphist'),
  },
  'three-in-log': { done: contacts(3), open: room, complete: withContacts(3) },
  'six-in-log': { done: contacts(6), open: room, complete: withContacts(6) },
  'ten-in-log': { done: contacts(10), open: room, complete: withContacts(10) },
  'no-repeats': {
    done: (p) => p.radio.cleanFast,
    open: (p) => room(p) && p.radio.contacts >= 10,
    complete: (p) => ({ ...p, radio: { ...p.radio, cleanFast: true } }),
  },
  'rank-signal-master': {
    done: rank('signal-master'),
    open: rankOpen('signal-master'),
    complete: withRank('signal-master'),
  },
  'thirty-by-ear': {
    done: (p) => p.rush.topWpm >= GHOST_WPM,
    open: rush,
    complete: (p) => ({ ...p, rush: { ...p.rush, topWpm: Math.max(p.rush.topWpm, GHOST_WPM) } }),
  },
  'thirty-by-hand': {
    done: (p) => fastest(p) <= GHOST_DIT_MS,
    open: always,
    complete: withDit(GHOST_DIT_MS),
  },
  'rank-ghost': { done: rank('ghost'), open: rankOpen('ghost'), complete: withRank('ghost') },
  'forty-winters': { done: finalePassed, open: finaleOpen, complete: withTrial(FINALE_ID) },
};

type Built = RoadStep & Check;

function build(): { steps: Built[]; chapters: RoadChapter[] } {
  const steps: Built[] = [];
  const chapters: RoadChapter[] = CHAPTERS.map((c) => ({
    number: c.number,
    title: c.title,
    intro: c.intro,
    outro: c.outro,
  }));
  for (const item of pack.items) {
    if (item.type === 'road-chapter') {
      chapters.push(ChapterData.parse(item.data));
    } else if (item.type === 'road-step') {
      const id = slug(item.id);
      const check = MORSE_CHECKS[id];
      if (!check) throw new Error(`content/morse/road.json: no check for ${id}`);
      steps.push({ id, ...StepData.parse(item.data), ...check });
    } else if (item.type === 'road-lamps') {
      const { chapter, chars } = LampsData.parse(item.data);
      const beats = CHAPTERS.find((c) => c.number === chapter)?.lamps;
      for (const char of chars) {
        const at = KOCH.indexOf(char);
        if (at < 0) throw new Error(`content/morse/road.json: no character ${char}`);
        steps.push({
          id: `lamp:${char}`,
          chapter,
          kind: 'lesson',
          door: 'koch',
          // “Lamp U”, but “Lamp for the period (.)”.
          title: `Lamp ${charLabel(char).replace(/^the /, 'for the ')}`,
          invite: `Light the next lamp: learn ${charLabel(char)}.`,
          beat: beats?.get(char),
          done: (p) => p.unlocked >= at + 1,
          complete: (p) => ({ ...p, unlocked: Math.max(p.unlocked, at + 1) }),
          // The lesson teaches the next character in order, and a chapter's trial holds the gate.
          open: (p) => p.unlocked === at && !pendingTrial(p),
        });
      }
    } else if (item.type === 'road-trial') {
      const { chapter } = TrialData.parse(item.data);
      const c = CHAPTERS.find((x) => x.number === chapter);
      if (!c) throw new Error(`content/morse/road.json: no chapter ${chapter}`);
      steps.push({
        id: `trial:${chapter}`,
        chapter,
        kind: 'trial',
        door: 'trial',
        title: `Trial: ${c.trial.name}`,
        invite: `Face ${inSentence(c.trial.name)}.`,
        beat: c.outro,
        done: (p) => p.trials.includes(chapter),
        complete: (p) => ({ ...p, trials: [...new Set([...p.trials, chapter])] }),
        open: (p) => pendingTrial(p)?.number === chapter,
      });
    }
  }
  chapters.sort((a, b) => a.number - b.number);
  return { steps: withIntros(steps, chapters), chapters };
}

const built = build();
export const MORSE_ROAD: readonly RoadStep[] = built.steps;
export const MORSE_ROAD_CHAPTERS: readonly RoadChapter[] = built.chapters;
export const QUESTLINE = CHAPTERS[0]?.questline ?? 'The Silent Beacon';

/**
 * Does the step stand before the first one a placed player was put at (the lamp after their last
 * known letter; with every letter known, the last trial)? False for someone never placed.
 */
function beforeStart(s: RoadStep, p: MorseProgress): boolean {
  if (!p.placed) return false;
  const next = KOCH[p.placed];
  const first = next ? `lamp:${next}` : `trial:${CHAPTERS.length}`;
  return MORSE_ROAD.indexOf(s) < MORSE_ROAD.findIndex((x) => x.id === first);
}

/**
 * Counted as done but never done: a lesson before the start, or another step there whose own
 * check is still false. The journey must not claim it.
 */
export const morseSkipped = (s: RoadStep, p: MorseProgress) =>
  beforeStart(s, p) && (s.kind === 'lesson' || !(s as Built).done(p));

export const morseRules: RoadRules<MorseProgress> = {
  done: (s, p) => (s as Built).done(p) || beforeStart(s, p),
  open: (s, p) => (s as Built).open(p),
  // Nothing in the tower needs a second day or an allowance: its contacts fall back to a script.
  waiting: () => null,
  complete: (s, p) => (s as Built).complete(p),
};

/**
 * The saved state of a test account standing at step `n` (every step before it done), in the
 * shape `parseProgress` reads; `MORSE_ROAD.length` finishes the road (#855).
 */
export const morseSeed = (n: number): unknown =>
  JSON.parse(JSON.stringify(seedTo(MORSE_ROAD, morseRules, n, NEW_PROGRESS)));

/** Is this step done? For tests and a hall’s journey. */
export const morseDone = (step: RoadStep, p: MorseProgress) => morseRules.done(step, p);

const STATION_LINE: Record<string, string> = {
  koch: 'Tonight: a run on the stair, to keep every sound sharp.',
  recognition: 'Tonight: Instant Recognition. Name each letter before its lamp fades.',
  sending: 'Tonight: the brass key. A sending drill keeps your hand steady.',
  words: 'Tonight: the Codebook. Copy whole words by ear.',
  radio: 'Tonight: the Radio Room. Somebody is calling.',
};

function meanwhile(p: MorseProgress, ctx: RoadContext): Meanwhile {
  if (ctx.due > 0) {
    const n = ctx.due === 1 ? '1 sound is' : `${ctx.due} sounds are`;
    return { door: 'koch', line: `Tonight: ${n} due for review on the stair.`, why: 'reviews' };
  }
  if (ctx.contractDoor) {
    return {
      door: ctx.contractDoor,
      line: 'Tonight: a contract is waiting in the tower.',
      why: 'contract',
    };
  }
  const open = [
    'koch',
    'recognition',
    'sending',
    ...(wordsOpen(p) ? ['words'] : []),
    ...(farPassed(p) ? ['radio'] : []),
  ];
  const door = stationOfDay(open, ctx.today) ?? 'koch';
  return { door, line: bestLine(door, p) ?? STATION_LINE[door] ?? '', why: 'station' };
}

/**
 * A personal best to chase at a station, once there is one (task 4.1, the long evenings): what a
 * player keeps coming back for after the road ends.
 */
function bestLine(door: string, p: MorseProgress): string | null {
  const dit = fastestDit(p);
  const rung = nextRung(p);
  if (door === 'koch' && rung)
    return `Tonight: a run on the stair at ${topSpeed(p)} wpm. Two days at 90% open the ${rung} wpm rung.`;
  if (door === 'recognition' && p.recognition.best > 0)
    return `Tonight: Instant Recognition. Your best is ${p.recognition.best}: beat it.`;
  if (door === 'sending' && dit)
    return `Tonight: the brass key. Your fastest drill is ${Math.round(wpmFor(dit))} wpm: beat it.`;
  if (door === 'words' && p.words.best > 0)
    return `Tonight: the Codebook. Your best round is ${p.words.best} words: beat it.`;
  return null;
}

/** Where a player stands on The Silent Beacon, and the one thing to do now. */
export function morseRoad(state: unknown, ctx: RoadContext): RoadAnswer {
  const p = parseProgress(state);
  const road = answer(
    QUESTLINE,
    MORSE_ROAD,
    MORSE_ROAD_CHAPTERS,
    walk(MORSE_ROAD, p, morseRules, ctx),
    () => meanwhile(p, ctx),
  );
  // Placed: what is behind the start was never walked (#1549).
  return p.placed ? { ...road, skipped: true } : road;
}
