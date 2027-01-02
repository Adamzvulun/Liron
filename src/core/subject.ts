import type { ComponentType } from 'react';
import type { PartnerAsk, PartnerReply } from './partner.ts';
import type { Heard } from './speech.ts';
import type { RoundKind, RoundsApi } from './fellowship/challenges.ts';
import type { WireApi } from './fellowship/wire.ts';
import type { ReviewGrade, ReviewPhase } from './srs/scheduler.ts';
import type { SkillRating } from './rating/ratings.ts';
import type { Item, Lesson } from './content/schema.ts';
import type { RoadAnswer, RoadContext } from './road/road.ts';
import type { LedgerAnswer, LedgerLook } from './player/ledger.ts';
import type { RoadFacts } from './road/facts.ts';
import type { Replay } from './road/replay.ts';
import type { PlaceId as PictureId } from './places/pictures.ts';

export type { ReviewGrade, ReviewPhase, SkillRating };

// The contract between the platform and a subject (ADR 0003, ADR 0019).
// A subject is a self-contained module in src/subjects/<id>/. It describes itself with
// SubjectInfo and reports progress only through the SubjectApi the platform hands it, which is
// already bound to that subject's id: a subject can't write another subject's progress.

/** Same rule as the database's `subject_progress.subject_id` check. */
export const SUBJECT_ID = /^[a-z][a-z0-9-]{1,31}$/;

/** The square's buildings that can hold a subject's hall (the city's art has two so far). */
/** The most items `dueItems({ only })` asks about at once. */
export const MAX_DUE_ONLY = 200;

export const HALL_BUILDINGS = ['tower', 'caravanserai'] as const;
export type HallBuilding = (typeof HALL_BUILDINGS)[number];

/** A subject's line on the Notice Board. */
export interface SubjectQuest {
  text: string;
  /** Words in the subject's own script, shown after the text with their language and direction. */
  script?: { text: string; lang: string; dir: 'ltr' | 'rtl' };
}

/** What the platform knows about a subject. */
export interface SubjectInfo {
  /** Stable id, used in URLs and storage keys. Never change it once used. */
  id: string;
  /**
   * The subject's place in the city, shown as a sign (always capitals). The unsaved-progress
   * warning says “finish a lesson in the <place>”, so a finished lesson there must save its state.
   */
  place: string;
  /** What you learn there, in plain words. */
  tagline: string;
  /** The subject, in a word, under the hall’s name where a player picks stories (#1601). */
  teaches: string;
  /** CSS colour for the subject's guild hue. */
  guildColor: string;
  /**
   * The city building its hall is in: one of the square's hall buildings (ADR 0019). A subject
   * with none isn't in the city yet: a new building is new city art (an empty plot painted).
   */
  building?: HallBuilding;
  /**
   * Its line on the Notice Board: where a learner picks up today, linking to its building.
   * Shown with no reward until quests are real (E10, #46).
   */
  quest?: SubjectQuest;
  /**
   * What its button on the first page says (docs/game/the-road.md §8), as an invitation:
   * “Climb the Signal Tower”.
   */
  welcome?: string;
  /** Asks for the code of its hall, before the player is through the door (#137). */
  fetchHall?: () => Promise<unknown>;
  /** Asks for the code `road` needs, so it comes beside the progress it reads (#137). */
  fetchRoad?: () => Promise<unknown>;
  /**
   * Its road (docs/game/the-road.md): where the learner stands on its one linear story and the
   * one thing to do now, from its own saved state and what the platform knows about today.
   * Async so a subject can load its road lazily, keeping the square's first load small (#124).
   */
  road?: (state: unknown, ctx: RoadContext) => Promise<RoadAnswer>;
  /**
   * What the admin's Test tab needs (#859): its road's steps, the saved state of an account
   * standing at step n, and the highest `?level=` of each door that takes one. Async so it loads
   * lazily. Never called for a player.
   */
  testRoad?: () => Promise<TestRoad>;
  /**
   * Its block of the ledger in Your House (docs/game/ledger.md): what the learner has learned,
   * from its saved state and the cards the platform hands it. Async so it loads lazily.
   */
  ledger?: (state: unknown, look: LedgerLook) => Promise<LedgerAnswer>;
  /**
   * Its challenge rounds, from its saved state (#1000, #1170): per kind, null when it is open,
   * else the words for what opens it. Only a subject with scored rounds has one.
   */
  challenges?: (state: unknown) => Promise<Partial<Record<RoundKind, string | null>>>;
  /** Its part of the milestone check, loaded when the check opens (docs/game/milestone-check.md). */
  milestone?: () => Promise<MilestoneKit>;
  /**
   * Its chapter of the Guidebook (docs/game/the-guide.md §3.5): what the hall is for and a line
   * for each station, in its own words. Async so it loads only when the Guidebook opens. A
   * subject with a hall must have one (a test checks).
   */
  guidebook?: () => Promise<GuideChapter>;
  /** Its Morse table, for the house’s telegraph table (#1959): dots and dashes, or undefined. */
  morseCode?: () => Promise<(char: string) => string | undefined>;
  /** The songs learned there, for the house’s gramophone (#1959): what stands in its panel. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each subject has its own state
  songsPanel?: () => Promise<ComponentType<{ api: SubjectApi<any> }>>;
  /**
   * The skills this subject rates separately (ADR 0010), e.g. Morse: receive, send, head-copy.
   * Same format as subject ids. If listed, ratings for any other skill are refused.
   */
  skills?: readonly string[];
  /**
   * What the subject shows inside its place in the city (its hall). The platform hands it the
   * subject's own API.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each subject has its own state
  Hall?: ComponentType<{ api: SubjectApi<any> }>;
  /** The pictures its hall's rooms are drawn on: fetched as the player heads there. */
  hallPlaces?: readonly PictureId[];
}

/**
 * A step opened by the keeper: what it draws; why this account can't use it, in words; or null
 * when the road has no such step or nothing to open there (a rank).
 */
export type OpenStep = (stepId: string, facts: RoadFacts) => Replay | string | null;

/** A subject's road as the admin's Test tab uses it. */
export interface TestRoad {
  steps: readonly { id: string; title: string; chapter: number; kind?: string }[];
  chapters: readonly { number: number; title: string }[];
  /** The saved state (serialized, as the database holds it) with every step before `n` done. */
  seed(n: number): unknown;
  /** Door id to its highest level. */
  levels: Readonly<Record<string, number>>;
  /** Door id to its name in the hall. */
  doorNames?: Readonly<Record<string, string>>;
}

/** What the milestone check asks of a subject (docs/game/milestone-check.md). */
export interface MilestoneKit {
  /** Six can-do statements in our own words (content/<subject>/milestone.json). */
  statements: readonly string[];
  /**
   * A short probe of where the learner is now. It must change no review or rating. It calls
   * `onDone` with the score in percent, or null when there was nothing to ask to begin with.
   */
  Probe: ComponentType<{
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each subject has its own state
    api: SubjectApi<any>;
    onDone: (percent: number | null) => void;
    /** The score is being saved: the probe’s buttons show that they take no press. */
    busy: boolean;
    /** The learner left: nothing is saved for this guild. */
    onSkip: () => void;
    /** What the probe asks about couldn't be loaded: not the same as the player leaving. */
    onFail: () => void;
  }>;
}

/** A guild's chapter of the Guidebook. */
export interface GuideChapter {
  title: string;
  text: string;
  stations: readonly { title: string; text: string }[];
}

/** Where one item stands in spaced repetition. */
export interface ReviewStatus {
  due: Date;
  phase: ReviewPhase;
  reps: number;
  lapses: number;
  /** A review of it isn't saved yet (on its way, or held), so the item isn't due meanwhile. */
  waiting?: boolean;
}

/** The platform's totals for one subject. */
export interface SubjectProgress {
  xp: number;
  minutes: number;
}

/** One moment in a session that a daily contract may count (ADR 0032). */
export interface SessionEvent {
  kind: string;
  count?: number;
}

/**
 * A finished session, saved all at once (ADR 0031): either all of it is stored or none of it.
 * Every part is optional; what's there is applied in this order: state, reviews, results, then
 * XP and minutes.
 */
export interface SessionReport<State extends object = Record<string, unknown>> {
  /** The subject's new state (replaces the old one). */
  state?: State;
  /** Spaced-repetition reviews, in order (an item may appear twice; the second builds on it). */
  reviews?: readonly { itemId: string; grade: ReviewGrade }[];
  /** Rated answers, in order, as for `recordResult`. */
  results?: readonly { skill: string; itemId: string; score: number; itemSeed?: number }[];
  /** XP earned (a whole number, 0 to 10,000). */
  xp?: number;
  /** Minutes practised (rounded as for `recordPractice`). */
  minutes?: number;
  /**
   * Moments that matter for daily contracts (ADR 0032), e.g. `{ kind: 'run-90' }`. A kind is a
   * short id the subject declares with its contract templates; others are ignored. `count`
   * defaults to 1 (at most 100).
   */
  events?: readonly SessionEvent[];
  /** When the session ended (default: now). */
  at?: Date;
  /**
   * The session's id. Sending the same id again applies nothing, so pass the same one when
   * retrying a save. Default: a new random id.
   */
  sessionId?: string;
}

/** A save refused because progress changed elsewhere: writing the old state back would undo it. */
export class MovedOnError extends Error {
  override name = 'MovedOnError';
}

/**
 * Saves that didn't get through: 'kept' on this device, or 'open' only while this page is;
 * 'saved' once they got through; null when none has waited.
 */
export type SaveStatus = 'kept' | 'open' | 'saved' | 'newest' | null;

/**
 * Everything a subject may ask of the platform. `State` is the subject's own saved data
 * (any JSON object); the platform stores it and never looks inside.
 */
export interface SubjectApi<State extends object = Record<string, unknown>> {
  readonly subjectId: string;
  /**
   * Earned XP (a whole number, 1 to 10,000). Counts towards the level, today and this subject,
   * and pays gold and gems (docs/game/economy.md). Guideline: about 10 XP per minute of learning.
   */
  awardXP(amount: number): Promise<void>;
  /** Time spent practising, in minutes (rounded to whole minutes; under 30 s counts as nothing). */
  recordPractice(minutes: number): Promise<void>;
  /**
   * Saves a finished session in one go (ADR 0031): its state, reviews, ratings, XP and time.
   * Use this at the end of a session; the single calls below are for one-off actions.
   */
  saveSession(report: SessionReport<State>): Promise<void>;
  /** This subject's totals. */
  progressSummary(): Promise<SubjectProgress>;
  /** The subject's saved state, or null if it never saved any. A screen's later saves build on it. */
  loadState(): Promise<State | null>;
  /** The same for a reader that never saves (the road, a ledger): it changes what no save builds on. */
  peek(): Promise<State | null>;
  /**
   * Replaces the subject's saved state. A state that doesn't get through is kept for the next door
   * to build on; with `keep: false` it is dropped, for a change the player is told didn't happen.
   */
  saveState(state: State, options?: { keep?: boolean }): Promise<void>;
  /** Calls `tell` with what waits to be saved, now and as it changes; returns the way to stop. */
  watchSaves(tell: (status: SaveStatus) => void): () => void;
  /** Whether the open screens hold older progress than the database: they are to open afresh. */
  behind(): boolean;
  /** Called as a screen opens, before it loads: what it holds from now on is current. */
  catchUp(): void;
  /** The player has been told that this is their newest progress. */
  heard(): void;
  /** Sends what waits, without waiting for the connection or the next save. */
  saveNow(): Promise<void>;
  /**
   * Says a round is under way, with answers not saved yet, until the returned function is called:
   * an emailed link for another account asks before it would end it (#1431).
   */
  holdRound(): () => void;
  /** Marks unsent work a screen holds, until the returned function is called. */
  holdUnsaved(): () => void;
  /**
   * Spaced repetition (ADR 0022). Records how well the learner knew an item (any stable id the
   * subject chooses, up to 128 characters) and returns when it's due again.
   */
  recordReview(itemId: string, grade: ReviewGrade, at?: Date): Promise<ReviewStatus>;
  /**
   * Items due for review now (or at `now`), most overdue first. `only` asks about those items
   * alone (at most 200), so a station's reviews aren't crowded out by the subject's other due cards.
   * One whose review still waits to be saved is left out, as `reviewStatus` marks it waiting.
   */
  dueItems(options?: {
    limit?: number;
    now?: Date;
    only?: readonly string[];
  }): Promise<{ itemId: string; due: Date }[]>;
  /** Review status of the given items, any number of them. Items missing from the map have never been reviewed. */
  reviewStatus(itemIds: readonly string[]): Promise<Map<string, ReviewStatus>>;
  /**
   * Skill ratings (Glicko-2, ADR 0024). Records one answer to an item in one skill: `score` is
   * 1 for right, 0 for wrong, or anything between for partial credit. Both the learner's skill
   * rating and the item's rating move. A never-rated item starts at `itemSeed` (default 1000).
   */
  recordResult(
    skill: string,
    itemId: string,
    score: number,
    options?: { at?: Date; itemSeed?: number },
  ): Promise<{ learner: SkillRating; item: SkillRating }>;
  /** The learner's rating in each skill they have results in. */
  skillRatings(): Promise<Map<string, SkillRating>>;
  /** The given items' ratings in one skill. Items missing from the map are not rated yet. */
  itemRatings(skill: string, itemIds: readonly string[]): Promise<Map<string, SkillRating>>;
  /**
   * One of this subject's private content packs (ADR 0023), by source, e.g. `lingualism-pcav`:
   * copyrighted content that lives in Supabase, readable only when signed in (ADR 0011). Loaded
   * once and kept for the session.
   */
  privateContent(source: string): Promise<{ items: Item[]; lessons: Lesson[] }>;
  /**
   * A short-lived link to a private media file named in this subject's content (`media.path`).
   * Load the pack first: a path no loaded pack of this subject names is refused.
   */
  mediaUrl(path: string): Promise<string>;
  /**
   * Links to several media files in one request (#124), e.g. a session's recordings as it
   * starts, at most `MAX_MEDIA_LINKS`. Every path must be named, as for `mediaUrl`. Paths the
   * store couldn't sign are missing from the map.
   */
  mediaUrls(paths: readonly string[]): Promise<Map<string, string>>;
  /**
   * "Did it understand you?" (ADR 0014): what the speech model hears in a recording of the
   * learner (Palestinian Arabic for now). Sends the audio to Groq through our own function, so
   * call it only when the learner asks for the check, or when `recordingsChoice` has just
   * answered yes. Fails with a `SpeechError`, e.g. when the shared checks are used up.
   */
  transcribe(audio: Blob, use?: 'song'): Promise<Heard>;
  /**
   * The player's answer to "may your recordings of words and phrases go to Groq?" (#1791): null
   * until asked. Read it afresh before each send by itself; if it rejects, send nothing.
   */
  recordingsChoice(): Promise<boolean | null>;
  /** Saves that answer. Rejects when it can't be saved. */
  setRecordingsChoice(on: boolean): Promise<void>;
  /**
   * The AI partner (E15, ADR 0036): one line a character says, written by Groq through
   * our own function. Fails with a `PartnerError`, e.g. when today's replies are used up; every
   * caller keeps a scripted line to fall back on.
   */
  partner(ask: PartnerAsk): Promise<PartnerReply>;
  /** A regular's line read aloud as a WAV (ADR 0064); fails with a `PartnerError`. */
  voice(regular: number, text: string): Promise<Blob>;
  /** Whether this site has the regulars' voice switched on. */
  voiceOn(): Promise<boolean>;
  /**
   * Challenges between friends (task 3.4, docs/game/challenges.md): record a finished round's
   * score against the session that saved it (pass `sessionId` to `saveSession`), offer it to a
   * friend, or answer a friend's challenge with it.
   */
  rounds: RoundsApi;
  /**
   * Reports a finished game of Pairs (#1913): the day’s first pays, and the purse in the HUD
   * follows. The same key again answers as it did and pays nothing more.
   */
  finishPairs(key: string): Promise<{ paid: number }>;
  /** A live line to a friend (task 3.6, ADR 0046): your key's edges out, theirs in. */
  wire: WireApi;
}
