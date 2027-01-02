import { DEFAULT_LOOK, type Look } from '../avatar/looks.ts';
import type { SubjectProgress } from '../subject.ts';
import type { ScheduledReview, StoredCard } from '../srs/scheduler.ts';
import type { StoredRating } from '../rating/ratings.ts';
import type { Layout, RoomId } from '../home/layout.ts';
import { ACHIEVEMENTS, type MyAchievements } from '../achievements/achievements.ts';
import {
  addDays,
  DAILY_MINUTES_CAP,
  DAILY_XP_CAP,
  dailyChest,
  DEFAULT_DAILY_GOAL,
  levelForXp,
  rewardsFor,
  streakFrom,
} from './economy.ts';

/** The player's XP and currencies. */
export interface Wallet {
  xp: number;
  gold: number;
  gems: number;
}

/** Today's progress towards the daily goal, and the streak. */
export interface Today {
  /** The player's local date, YYYY-MM-DD. */
  day: string;
  minutes: number;
  goalMinutes: number;
  goalReached: boolean;
  streak: number;
  /** Streak shields held, 0 to 2 (ADR 0034). */
  shields: number;
  /** Missed days just before today that a shield covered. */
  shieldedDays: number;
}

/** Today, plus whether this call reached the goal and what the daily chest paid. */
export interface DayResult extends Today {
  goalReachedNow: boolean;
  chestGold: number;
  chestGems: number;
  /** Gold a won bet paid in this call, or 0 (#1911). */
  betPaid: number;
}

/** The bet on yourself (#1911): the daily goal seven days running. */
export interface MyBet {
  price: number;
  pays: number;
  /** When the seven days of a bet placed now would start. */
  starts: 'today' | 'tomorrow';
  /** The player’s daily goal now, in minutes. */
  goal: number;
  /** The newest bet, if there ever was one. */
  bet: {
    state: 'on' | 'won' | 'lost';
    /** The daily goal as it was at the bet. */
    goal: number;
    firstDay: string;
    today: string;
    /** For each of the seven days, whether its minutes reached the goal. */
    days: boolean[];
  } | null;
}

/** What placing a bet answers: the bet, and the purse after. */
export interface PlacedBet extends MyBet {
  wallet: { gold: number; gems: number; shields: number };
}

/** The three bets of the dice table (#1963): under seven, exactly seven, over seven. */
export type DiceBet = 'under' | 'seven' | 'over';

/** The dice table as it stands for the player today; its rules are content/core/dice.json. */
export interface DiceTable {
  /** Why no throw can be made: today’s goal, the day’s rounds, or the gold lost today. */
  closed: 'goal' | 'rounds' | 'down' | null;
  /** Today’s minutes and the daily goal. */
  minutes: number;
  goal: number;
  roundsLeft: number;
  /** What today’s rounds have cost so far; below 0 when ahead. */
  down: number;
}

/** What one throw came to, with the purse and the table after. */
export interface DiceThrow {
  dice: [number, number];
  bet: DiceBet;
  stake: number;
  paid: number;
  wallet: { gold: number; gems: number; shields: number };
  table: DiceTable;
}

/** What one recorded award did: the wallet afterwards, what was earned, any level-up, today. */
export interface Award extends Wallet {
  xpEarned: number;
  goldEarned: number;
  gemsEarned: number;
  levelBefore: number;
  level: number;
  today: DayResult;
  /** Daily contracts paid by the save of the round now ending (subjectApi). */
  contractsPaid?: string[];
}

/** A finished session, worked out and ready to save in one go (ADR 0031). */
export interface SessionWrite {
  /** Made by the app when the session ends; the same id is never applied twice. */
  sessionId: string;
  /** The subject's new state, or null to leave it as it is. */
  state: object | null;
  reviews: { itemId: string; review: ScheduledReview; reviewedAt: Date }[];
  results: {
    skill: string;
    itemId: string;
    score: number;
    learner: StoredRating;
    item: StoredRating;
  }[];
  xp: number;
  minutes: number;
  /** Moments for daily contracts (ADR 0032). */
  events: { kind: string; count: number }[];
  /** The marks `state` was built on: it is written only over one of them (ADR 0076). */
  on: Marks;
}

/**
 * Which save wrote a subject's state; null: none, or one from before the marks. A state is written
 * over the stored one only if that one's mark is among those it was built on (#1698).
 */
export type Marks = readonly (string | null)[];

export interface Saved {
  /** Whether the state sent was written; null when none was sent. */
  stateKept: boolean | null;
  /** The mark stored now. */
  saveId: string | null;
}

/** The database said no: sending the same again gets the same answer. */
export class Refused extends Error {}

/** One of today's contracts on the Notice Board (ADR 0032). */
export interface Contract {
  id: string;
  /** The subject it's for, or null for a habit contract. */
  subject: string | null;
  text: string;
  progress: number;
  target: number;
  gold: number;
  paid: boolean;
}

/** Today's contracts, with any paid just now and the wallet's gold after paying them. */
export interface TodaysContracts {
  day: string;
  contracts: Contract[];
  paidNow: string[];
  gold: number;
}

/** One subject's saved milestone check (docs/game/milestone-check.md). */
export interface MilestoneRow {
  subject: string;
  /** The player's day, YYYY-MM-DD. */
  day: string;
  /** Six can-do answers: 0 not yet, 1 with help, 2 yes. */
  answers: number[];
  /** The probe's score in percent, or null when there was none to take. */
  probe: number | null;
}

/** An unopened reward chest (ADR 0033): what kind, and what earned it. */
export interface Chest {
  id: string;
  /** wooden, brass or jeweled (content/core/chests.json). */
  kind: string;
  source: 'contracts' | 'trial' | 'streak' | 'milestone' | 'market';
  /** contracts: the day; trial: "subject:chapter"; streak: "day:days"; market: the try’s key. */
  sourceKey: string;
}

/** What an opened chest held, rolled and paid by the database. */
export interface ChestContents {
  kind: string;
  gold: number;
  gems: number;
  /** Gear given, or (with itemGold) gear already owned, paid as its price in gold. */
  item: string | null;
  itemGold: number;
  /** A streak shield, or (with shieldGold) its price in gold when already holding 2. */
  shield: boolean;
  shieldGold: number;
  /** The wallet afterwards (absent when the chest was already open). */
  wallet?: { gold: number; gems: number; shields: number };
}

/** A chest just bought, opened (#1897). */
export interface BoughtChest extends ChestContents {
  id: string;
  /** How many chests can still be bought today. */
  left: number;
}

/** The chests for sale today (#1897), and how many the player can still buy. */
export interface ChestShop {
  left: number;
  kinds: { kind: string; gold: number; gems: number }[];
}

/** What a finished game of Pairs paid (#1913), and the wallet now. */
export interface PairsPaid {
  /** PAIRS_GOLD, or 0 when the day was already paid. */
  paid: number;
  wallet: { gold: number; gems: number; shields: number };
}

/** One of the Market's wares today (ADR 0033, #49). */
export interface Ware {
  id: string;
  kind: 'gear' | 'color' | 'functional' | 'furniture' | 'style';
  /** The gear slot; null for colors, functional items and furniture. */
  slot: string | null;
  rarity: string;
  price: number;
  /** Owned already (a streak shield: holding 2, the most you can). */
  owned: boolean;
  affordable: boolean;
}

/** The Market's stall today: 5 wares, the same for everyone. */
export interface MarketStall {
  day: string;
  wares: Ware[];
  /** Absent on a database from before chests were sold. */
  chests?: ChestShop;
}

/** The player's own profile fields the app shows. */
export interface Profile {
  /** The name the player chose; empty until they choose one. */
  displayName: string;
  /** How the player's avatar looks (#28, #29). */
  avatar: Look;
  /** Ids of the items the player owns (ADR 0033). */
  owned: string[];
  /** Only while the keeper's samples are on (sampleGear.ts): what is shown but not theirs. */
  sample?: {
    gear: string[];
    titles: string[];
    /** Item ids: furniture, `wallpaper-…` and `floor-…`. */
    home: string[];
  };
  /** The title worn under the name (#177); '' for none, when the level's title shows. */
  title: string;
  /** Ids of the guide's lines the player has been shown (the-guide.md §4, #407). */
  guideSeen: string[];
  /** Ids of the subjects whose story the player switched off (#1487). */
  subjectsOff: string[];
}

/** Names are 1-40 characters after trimming (the database checks the length too). */
export const MAX_NAME_LENGTH = 40;
/** A name as it is saved: trimmed, and runs of spaces made one. */
export const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ');

/** FSRS's state number for a card in long-term review (0 new, 1 learning, 2 review, 3 relearning). */
export const REVIEW_STATE = 2;

/** A card as the ledger reads it: FSRS's interval in days, and how many reviews it has had. */
export interface CardSummary {
  itemId: string;
  interval: number;
  reps: number;
}

/** No answer came from the server: it may or may not have done what was asked. */
export class Unreachable extends Error {}

/** What the Market says when a buy or a gift got no answer. */
export const MARKET_UNREACHED =
  'We couldn’t reach the Market. Check your connection and try again.';

/** What a buy or a gift says when its answer is late or lost (#1418). */
export const NO_ANSWER = 'No answer came. It may still have gone through.';

/** The same for a gift once the purse has been read again: it tells whether it was paid. */
export const NO_ANSWER_PURSE = 'No answer came. The gold in your purse shows whether it was paid.';

/** What a buy or a gift says when its ware is no longer for sale. */
export const WARE_GONE = 'That’s gone; the stall has new wares today.';

/** Where progress is kept. Supabase in the app, memory in tests. Not used by subjects directly. */
export interface ProgressStore {
  /** Adds XP and minutes to a subject, to today and to the wallet; pays gold, gems, chests. */
  record(subjectId: string, xp: number, minutes: number): Promise<Award>;
  wallet(): Promise<Wallet>;
  /** Today's contracts (picked once a day); finished ones are paid first (ADR 0032). */
  todaysContracts(): Promise<TodaysContracts>;
  /** The player's unopened chests, oldest first (ADR 0033). */
  chests(): Promise<Chest[]>;
  /** Opens a chest: the database rolls and pays it, once. */
  openChest(id: string): Promise<ChestContents>;
  /**
   * Reports a finished game of Pairs (#1913): the first of the day pays. The key is made when the
   * game ends; the same one again answers as it did and pays nothing more.
   */
  finishPairs(key: string): Promise<PairsPaid>;
  /** Today's Market stall (#49). */
  market(): Promise<MarketStall>;
  /** Buys a chest and opens it (#1897); the same key again takes nothing. */
  buyChest(kind: string, key: string): Promise<BoughtChest>;
  /** Buys one of today's wares: the database takes the gold and gives the item, or refuses. */
  buyItem(id: string): Promise<{ gold: number; gems: number; shields: number }>;
  /** The bet's rules and the newest bet (#1911); changes nothing. */
  myBet(): Promise<MyBet>;
  /** Places a bet: the database takes the gold, or refuses; the same key again takes nothing. */
  placeBet(key: string): Promise<PlacedBet>;
  /** The dice table today (#1963); changes nothing. */
  myDice(): Promise<DiceTable>;
  /** Throws the dice and reads what came up; the same key again takes nothing. */
  throwDice(key: string, bet: DiceBet, stake: number): Promise<DiceThrow>;
  profile(): Promise<Profile>;
  setDisplayName(name: string): Promise<void>;
  setAvatar(look: Look): Promise<void>;
  /** Adds ids to what the guide has shown the player; ids already there stay once (#407). */
  markGuideSeen(ids: readonly string[]): Promise<void>;
  /**
   * Switches a subject's story off or on (#1487); returns what is off now. The database refuses
   * to switch the last one off.
   */
  setSubject(subjectId: string, on: boolean): Promise<string[]>;
  /**
   * The player's room as saved (task 7.3): read it with `parseLayout`, and show the starter
   * room when it is null or unreadable. Kept raw so the store doesn't load the home's rules.
   */
  home(where?: RoomId): Promise<unknown>;
  /** Saves the whole room; the database refuses it, saving nothing, if any rule fails. */
  saveHome(layout: Layout, where?: RoomId): Promise<void>;
  /** What both rooms have ever held beyond the starter room (task 8.2): only ever grows. */
  homeHeld(): Promise<string[]>;
  /**
   * Opens the roof (task 8.4): the database takes its price in gems and gives an empty roof,
   * once. Returns the purse after. Until then `home('roof')` is null.
   */
  openRoof(): Promise<{ gold: number; gems: number }>;
  /** The player's achievements (#177): any now met are given first, and their gems paid. */
  achievements(): Promise<MyAchievements>;
  /** Wears an earned title, or none with ''; the database refuses one not earned. */
  setTitle(title: string): Promise<void>;
  today(): Promise<Today>;
  /** Changes the daily goal; lowering it below today's minutes reaches today's goal at once. */
  setDailyGoal(minutes: number): Promise<{ wallet: Wallet; today: DayResult }>;
  /** The IANA time zone that decides when the player's day starts. */
  setTimeZone(zone: string): Promise<void>;
  summary(subjectId: string): Promise<SubjectProgress>;
  /** The subjects with saved progress, the one practiced most recently first. */
  practiced(): Promise<string[]>;
  /** The saved state with its mark, read together. */
  loadState(subjectId: string): Promise<{ state: object | null; mark: string | null }>;
  /**
   * Writes the state if it was built on the stored one; the same `id` again answers true. Without
   * `save` it always writes, as a page from before the marks does.
   */
  saveState(subjectId: string, state: object, save?: { on: Marks; id: string }): Promise<Saved>;
  /** Stored FSRS cards for the given items (missing items have never been reviewed). */
  reviewCards(subjectId: string, itemIds: readonly string[]): Promise<Map<string, StoredCard>>;
  /**
   * Items due at `now`, most overdue first. A card in long-term review (FSRS state 2) that falls
   * due by `dayEnd` counts as due too, so a word answered last night is due this morning.
   */
  dueCards(
    subjectId: string,
    now: Date,
    limit: number,
    dayEnd?: Date,
    /** Only these items; all of the subject's when left out. */
    only?: readonly string[],
  ): Promise<{ itemId: string; due: Date }[]>;
  /** Every card of a subject, with its interval and review count (docs/game/ledger.md). */
  cardSummary(subjectId: string): Promise<CardSummary[]>;
  /** The item of each review of a subject since `since`: one entry per review. */
  reviewsSince(subjectId: string, since: Date): Promise<string[]>;
  /** The minutes practiced on each day that has any, every subject together. */
  activity(): Promise<{ day: string; minutes: number }[]>;
  /** Every milestone check saved, oldest first. */
  milestoneChecks(): Promise<MilestoneRow[]>;
  /** Saves a subject's check for today; the first ever also gives one small chest. */
  saveMilestoneCheck(
    subject: string,
    answers: readonly number[],
    probe: number | null,
  ): Promise<void>;
  /** Saves a review: the card's new state and the log entry, together. */
  saveReview(
    subjectId: string,
    itemId: string,
    review: ScheduledReview,
    reviewedAt: Date,
  ): Promise<void>;
  /** The learner's stored ratings in this subject, by skill. */
  skillRatings(subjectId: string): Promise<Map<string, StoredRating>>;
  /** Stored ratings of the given items in one skill. */
  itemRatings(
    subjectId: string,
    skill: string,
    itemIds: readonly string[],
  ): Promise<Map<string, StoredRating>>;
  /** Saves one result: both new ratings and the log entry, together. */
  saveResult(
    subjectId: string,
    skill: string,
    itemId: string,
    score: number,
    learner: StoredRating,
    item: StoredRating,
  ): Promise<void>;
  /**
   * Saves a whole session in one transaction (ADR 0031). A session id seen before applies
   * nothing and returns `duplicate: true`. `award` is null when there was no XP or time. The
   * state gets the session's id as its mark, or is left out; a review or result older than one
   * stored for its item is left out too. Everything else counts either way.
   */
  saveSession(
    subjectId: string,
    session: SessionWrite,
  ): Promise<
    // With the daily contracts this session paid; the in-memory store has none.
    { duplicate: boolean; award: Award | null; contractsPaid?: string[] } & Saved
  >;
}

/** An in-memory store with the same rules as the database, for tests. */
export function memoryStore(
  clock: { today: () => string } = { today: () => new Date().toISOString().slice(0, 10) },
): ProgressStore & {
  travel(days: number): void;
  /** Gives an achievement, as the database would once its condition is met. */
  earnAchievement(id: string): void;
  reviewLog: readonly object[];
  ratingLog: readonly object[];
} {
  type Row = SubjectProgress & { state: object | null; mark: string | null; at: number };
  const subjects = new Map<string, Row>();
  // Counts writes, so `practiced` knows which subject was saved last.
  let tick = 0;
  const get = (id: string) => {
    let s = subjects.get(id);
    if (!s) subjects.set(id, (s = { xp: 0, minutes: 0, state: null, mark: null, at: 0 }));
    return s;
  };
  const wallet: Wallet = { xp: 0, gold: 0, gems: 0 };
  const homes = new Map<RoomId, Layout>();
  // Every room saved, for what it has ever held (task 8.2).
  const saved: Layout[] = [];
  const profile: Profile = {
    displayName: '',
    avatar: DEFAULT_LOOK,
    owned: [],
    title: '',
    guideSeen: [],
    subjectsOff: [],
  };
  /** Achievement ids earned, with when; tests give them through `earnAchievement`. */
  const achieved = new Map<string, string>();
  const days = new Map<string, { xp: number; minutes: number; reached: boolean }>();
  const checks: MilestoneRow[] = [];
  const cards = new Map<string, { due: Date; card: StoredCard }>(); // key: subject/item
  const reviewLog: { subjectId: string; itemId: string; rating: number; at: Date }[] = [];
  const skillRatings = new Map<string, StoredRating>(); // key: subject/skill
  const itemRatings = new Map<string, StoredRating>(); // key: subject/skill/item
  const ratingLog: { subjectId: string; skill: string; itemId: string; score: number }[] = [];
  const savedSessions = new Set<string>();
  let goal = DEFAULT_DAILY_GOAL;
  let offset = 0;
  const todayIs = () => addDays(clock.today(), offset);
  // What record_progress refuses, checked before anything is written.
  const checkAmounts = (xp: number, minutes: number) => {
    if (xp < 0 || minutes < 0 || xp > 10_000 || minutes > 240 || (xp === 0 && minutes === 0))
      throw new Refused(`invalid amounts: xp ${xp}, minutes ${minutes}`);
  };
  const takes = (id: string, on: Marks) => {
    const { state, mark } = get(id);
    if (mark !== null) return on.includes(mark);
    return !state || !Object.keys(state).length || on.includes(null);
  };
  const write = (id: string, state: object, mark: string) =>
    Object.assign(get(id), { state: structuredClone(state), mark, at: ++tick });
  const goalDays = () => [...days].filter(([, d]) => d.reached).map(([day]) => day);
  const status = (): Today => {
    const day = todayIs();
    const d = days.get(day);
    return {
      day,
      minutes: d?.minutes ?? 0,
      goalMinutes: goal,
      goalReached: d?.reached ?? false,
      streak: streakFrom(goalDays(), day),
      // Shields are bought and won only through the database (schema tests); none here.
      shields: 0,
      shieldedDays: 0,
    };
  };
  const checkGoal = (): DayResult => {
    const d = days.get(todayIs());
    let chest = { gold: 0, gems: 0 };
    const now = Boolean(d && !d.reached && d.minutes >= goal);
    if (d && now) {
      d.reached = true;
      chest = dailyChest(status().streak);
      wallet.gold += chest.gold;
      wallet.gems += chest.gems;
    }
    return {
      ...status(),
      goalReachedNow: now,
      chestGold: chest.gold,
      chestGems: chest.gems,
      betPaid: 0,
    };
  };
  const store: ProgressStore & {
    travel(days: number): void;
    earnAchievement(id: string): void;
    reviewLog: readonly object[];
    ratingLog: readonly object[];
  } = {
    reviewLog,
    ratingLog,
    // Contracts are picked and paid only by the database (schema tests); none here.
    async todaysContracts() {
      return { day: todayIs(), contracts: [], paidNow: [], gold: wallet.gold };
    },
    // Chests too are granted and rolled only by the database (schema tests).
    async chests() {
      return [];
    },
    async openChest() {
      throw new Error('Chests open only in the database');
    },
    async finishPairs() {
      throw new Error('Pairs pays only in the database');
    },
    // The Market sells only through the database (schema tests).
    async market() {
      return { day: todayIs(), wares: [] };
    },
    async buyChest() {
      throw new Error('The Market sells only through the database');
    },
    async buyItem() {
      throw new Error('The Market sells only through the database');
    },
    // Bets are placed and paid only by the database (bets tests).
    async myBet() {
      throw new Error('Bets are kept only in the database');
    },
    async placeBet() {
      throw new Error('Bets are kept only in the database');
    },
    // The dice are thrown only by the database (dice tests).
    async myDice() {
      throw new Error('The dice table is only in the database');
    },
    async throwDice() {
      throw new Error('The dice table is only in the database');
    },
    async saveSession(subjectId, s) {
      const answer = (duplicate: boolean, award: Award | null) => {
        const saveId = get(subjectId).mark;
        return { duplicate, award, saveId, stateKept: s.state && saveId === s.sessionId };
      };
      if (savedSessions.has(s.sessionId)) return answer(true, null);
      // A refused save leaves nothing behind, its id included, as the database's transaction does.
      if (s.xp > 0 || s.minutes > 0) checkAmounts(s.xp, s.minutes);
      if (s.reviews.some((r) => r.reviewedAt.getTime() > Date.now() + 86_400_000))
        throw new Refused('review time is in the future');
      savedSessions.add(s.sessionId);
      if (s.state && takes(subjectId, s.on)) write(subjectId, s.state, s.sessionId);
      // Compared with what was stored before this session, so its own answers all count. A stored
      // time still in the future (a fast clock) doesn't count as later.
      const now = new Date();
      const after = (stored: Date, asked: Date) => stored > asked && stored <= now;
      const reviews = s.reviews.filter(
        (r) =>
          !reviewLog.some(
            (l) => l.subjectId === subjectId && l.itemId === r.itemId && after(l.at, r.reviewedAt),
          ),
      );
      const results = s.results.filter((r) => {
        const stored = itemRatings.get(`${subjectId}/${r.skill}/${r.itemId}`);
        return !stored || !after(stored.ratedAt, r.learner.ratedAt);
      });
      // The learner's rating is one per skill: one made after all of this session's stays.
      const later = results.flatMap((r) => {
        const stored = skillRatings.get(`${subjectId}/${r.skill}`);
        const newest = results.every(
          (o) => o.skill !== r.skill || !stored || after(stored.ratedAt, o.learner.ratedAt),
        );
        return stored && newest ? [[r.skill, stored] as const] : [];
      });
      for (const r of reviews) await store.saveReview(subjectId, r.itemId, r.review, r.reviewedAt);
      for (const r of results)
        await store.saveResult(subjectId, r.skill, r.itemId, r.score, r.learner, r.item);
      for (const [skill, rating] of later) skillRatings.set(`${subjectId}/${skill}`, rating);
      const award =
        s.xp > 0 || s.minutes > 0 ? await store.record(subjectId, s.xp, s.minutes) : null;
      return answer(false, award);
    },
    async skillRatings(subjectId) {
      const found = new Map<string, StoredRating>();
      for (const [key, r] of skillRatings) {
        if (key.startsWith(`${subjectId}/`)) found.set(key.slice(subjectId.length + 1), { ...r });
      }
      return found;
    },
    async itemRatings(subjectId, skill, itemIds) {
      const found = new Map<string, StoredRating>();
      for (const id of itemIds) {
        const r = itemRatings.get(`${subjectId}/${skill}/${id}`);
        if (r) found.set(id, { ...r });
      }
      return found;
    },
    async saveResult(subjectId, skill, itemId, score, learner, item) {
      skillRatings.set(`${subjectId}/${skill}`, { ...learner });
      itemRatings.set(`${subjectId}/${skill}/${itemId}`, { ...item });
      ratingLog.push({ subjectId, skill, itemId, score });
    },
    travel(n) {
      offset += n;
    },
    async reviewCards(subjectId, itemIds) {
      const found = new Map<string, StoredCard>();
      for (const id of itemIds) {
        const c = cards.get(`${subjectId}/${id}`);
        if (c) found.set(id, structuredClone(c.card));
      }
      return found;
    },
    async dueCards(subjectId, now, limit, dayEnd = now, only) {
      const isDue = (c: { due: Date; card: StoredCard }) =>
        c.due <= now || (Number(c.card.state) === REVIEW_STATE && c.due <= dayEnd);
      const asked = only && new Set(only.map((i) => `${subjectId}/${i}`));
      return [...cards]
        .filter(
          ([key, c]) => key.startsWith(`${subjectId}/`) && (!asked || asked.has(key)) && isDue(c),
        )
        .sort(([, a], [, b]) => a.due.getTime() - b.due.getTime())
        .slice(0, limit)
        .map(([key, c]) => ({ itemId: key.slice(subjectId.length + 1), due: c.due }));
    },
    async cardSummary(subjectId) {
      return [...cards]
        .filter(([key]) => key.startsWith(`${subjectId}/`))
        .map(([key, c]) => ({
          itemId: key.slice(subjectId.length + 1),
          interval: Number(c.card.scheduled_days) || 0,
          reps: Number(c.card.reps) || 0,
        }));
    },
    async reviewsSince(subjectId, since) {
      return reviewLog
        .filter((r) => r.subjectId === subjectId && r.at >= since)
        .map((r) => r.itemId);
    },
    async activity() {
      return [...days]
        .filter(([, d]) => d.minutes > 0)
        .map(([day, d]) => ({ day, minutes: d.minutes }));
    },
    async milestoneChecks() {
      return structuredClone(checks);
    },
    async saveMilestoneCheck(subject, answers, probe) {
      const day = todayIs();
      if (!checks.some((c) => c.subject === subject && c.day === day))
        checks.push({ subject, day, answers: [...answers], probe });
    },
    async saveReview(subjectId, itemId, review, reviewedAt) {
      cards.set(`${subjectId}/${itemId}`, { due: review.due, card: structuredClone(review.card) });
      reviewLog.push({ subjectId, itemId, rating: review.rating, at: reviewedAt });
    },
    async practiced() {
      return [...subjects]
        .filter(([, s]) => s.at > 0)
        .sort(([, a], [, b]) => b.at - a.at)
        .map(([id]) => id);
    },
    async record(id, askedXp, askedMinutes) {
      checkAmounts(askedXp, askedMinutes);
      const day = todayIs();
      const d = days.get(day) ?? { xp: 0, minutes: 0, reached: false };
      const xp = Math.max(0, Math.min(askedXp, DAILY_XP_CAP - d.xp));
      const minutes = Math.max(0, Math.min(askedMinutes, DAILY_MINUTES_CAP - d.minutes));
      const s = get(id);
      s.at = ++tick;
      s.xp += xp;
      s.minutes += minutes;
      d.xp += xp;
      d.minutes += minutes;
      days.set(day, d);
      const before = wallet.xp;
      const earned = rewardsFor(before, before + xp);
      wallet.xp += xp;
      wallet.gold += earned.gold;
      wallet.gems += earned.gems;
      const today = checkGoal();
      return {
        ...wallet,
        xpEarned: xp,
        goldEarned: earned.gold,
        gemsEarned: earned.gems,
        levelBefore: levelForXp(before),
        level: levelForXp(wallet.xp),
        today,
      };
    },
    async wallet() {
      return { ...wallet };
    },
    async profile() {
      // Fresh copies, as the database gives: a caller changing one changes nothing kept.
      return structuredClone(profile);
    },
    async setDisplayName(name) {
      profile.displayName = name;
    },
    async setAvatar(look) {
      profile.avatar = structuredClone(look);
    },
    async markGuideSeen(ids) {
      profile.guideSeen = [...new Set([...profile.guideSeen, ...ids])].sort();
    },
    async setSubject(subjectId, on) {
      const others = profile.subjectsOff.filter((id) => id !== subjectId);
      profile.subjectsOff = on ? others : [...others, subjectId];
      return [...profile.subjectsOff];
    },
    async home(where = 'home') {
      const room = homes.get(where);
      return room ? structuredClone(room) : null;
    },
    async saveHome(layout, where = 'home') {
      if (where === 'roof' && !homes.has('roof')) throw new Error('roof closed');
      homes.set(where, structuredClone(layout));
      saved.push(structuredClone(layout));
    },
    async openRoof() {
      // Loaded here, so the store doesn't load the home's rules (as above).
      const { ROOF_PRICE, ROOF_STARTER } = await import('../home/layout.ts');
      if (homes.has('roof')) throw new Error('already open');
      if (wallet.gems < ROOF_PRICE) throw new Error('too few gems');
      wallet.gems -= ROOF_PRICE;
      homes.set('roof', structuredClone(ROOF_STARTER));
      return { gold: wallet.gold, gems: wallet.gems };
    },
    async homeHeld() {
      // Loaded here, so the store doesn't load the home's rules (as above).
      const { withHeld } = await import('../home/cozy.ts');
      return saved.reduce<string[]>((held, l) => withHeld(held, l), []);
    },
    async achievements() {
      return {
        title: profile.title,
        gems: wallet.gems,
        achievements: ACHIEVEMENTS.map((a) => ({
          id: a.id,
          progress: achieved.has(a.id) ? a.condition.n : 0,
          target: a.condition.n,
          earnedAt: achieved.get(a.id) ?? null,
        })),
      };
    },
    earnAchievement(id) {
      // Paid once, as the database pays an achievement's gems when it is given.
      if (achieved.has(id)) return;
      achieved.set(id, new Date().toISOString());
      wallet.gems += ACHIEVEMENTS.find((a) => a.id === id)?.gems ?? 0;
    },
    async setTitle(title) {
      if (title && !ACHIEVEMENTS.some((a) => a.title === title && achieved.has(a.id)))
        throw new Error('That title is not yours yet');
      profile.title = title;
    },
    async today() {
      return status();
    },
    async setDailyGoal(minutes) {
      // The range profiles.daily_goal_minutes allows.
      if (minutes < 5 || minutes > 240) throw new Error(`invalid daily goal: ${minutes}`);
      goal = minutes;
      const today = checkGoal();
      return { wallet: { ...wallet }, today };
    },
    async setTimeZone() {},
    async summary(id) {
      const { xp, minutes } = get(id);
      return { xp, minutes };
    },
    async loadState(id) {
      const { state, mark } = get(id);
      // As supabaseStore reads it: the database's empty state means "never saved".
      const none = state === null || Object.keys(state).length === 0;
      return { state: none ? null : structuredClone(state), mark };
    },
    async saveState(id, state, save) {
      if (!save) write(id, state, crypto.randomUUID());
      else if (get(id).mark !== save.id && takes(id, save.on)) write(id, state, save.id);
      else if (get(id).mark !== save.id) return { stateKept: false, saveId: get(id).mark };
      return { stateKept: true, saveId: get(id).mark };
    },
  };
  return store;
}
