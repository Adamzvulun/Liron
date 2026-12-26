// Fellowship quests and gifts (task 3.5, #330; ADR 0045). The database counts, pays and gives
// (migration 20270102000000_fellowship_quests_and_gifts.sql); this file reads what it says and
// makes the words.

import type { Db } from '../auth/db.ts';
import { NO_ANSWER, Unreachable } from '../progress/store.ts';

/** This week's quest for you and your friends together. */
export interface FellowshipQuest {
  id: string;
  metric: 'minutes' | 'event';
  target: number;
  gold: number;
  /** The week's Monday. */
  week: string;
  /** Everyone's part together, yours included. */
  total: number;
  mine: number;
  collected: boolean;
}

/** One line of the weekly league (#571). */
export interface LeagueRow {
  id: string;
  name: string;
  xp: number;
  me: boolean;
}

export interface League {
  rows: LeagueRow[];
  /** Your XP last week. */
  lastWeek: number;
  /** Last week's place and its bracket's gold; null when it placed nowhere (no XP, or past 13th). */
  reward: { place: number; gold: number; collected: boolean } | null;
}

/** A gift someone sent you. */
export interface Gift {
  id: number;
  from: string;
  name: string;
  item: string;
  day: string;
}

export type TogetherProblem =
  | 'not-friends'
  | 'not-for-sale'
  | 'owned'
  | 'gold'
  | 'daily-limit'
  | 'not-done'
  | 'not-helped'
  | 'collected'
  | 'sample'
  | 'failed';

export class TogetherError extends Error {
  constructor(readonly problem: TogetherProblem) {
    super(`Fellowship: ${problem}`);
    this.name = 'TogetherError';
  }
}

export interface TogetherSource {
  /** Null for a player with no friend. */
  quest(): Promise<FellowshipQuest | null>;
  /** This week's league; null for a player with no friend. */
  league(): Promise<League | null>;
  /** Pays this week's quest; resolves to your gold after. */
  collect(): Promise<number>;
  /** Pays last week's league bracket; resolves to your gold after. */
  collectLeague(): Promise<number>;
  /** Gives a friend one of today's wares; resolves to your gold after. */
  give(friendId: string, item: string): Promise<number>;
  gifts(): Promise<Gift[]>;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function readQuest(raw: unknown): FellowshipQuest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || (r.metric !== 'minutes' && r.metric !== 'event')) return null;
  return {
    id: r.id,
    metric: r.metric,
    target: Math.max(1, num(r.target)),
    gold: num(r.gold),
    week: typeof r.week === 'string' && DAY.test(r.week) ? r.week : '',
    total: num(r.total),
    mine: num(r.mine),
    collected: r.collected === true,
  };
}

/** Highest XP first, ties by name; only rows with an id and a number of XP, one per player. */
export function readLeague(raw: unknown): League | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.rows)) return null;
  const seen = new Set<string>();
  const rows: LeagueRow[] = [];
  for (const x of r.rows as unknown[]) {
    const o = x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
    if (typeof o.id !== 'string' || seen.has(o.id)) continue;
    seen.add(o.id);
    const name = typeof o.name === 'string' ? o.name.slice(0, 40).trim() : '';
    rows.push({ id: o.id, name: name || 'A traveler', xp: num(o.xp), me: o.me === true });
  }
  rows.sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name));
  const w =
    r.last_week && typeof r.last_week === 'object'
      ? (r.last_week as Record<string, unknown>)
      : null;
  const reward =
    w && num(w.place) >= 1 && num(w.gold) >= 1
      ? { place: num(w.place), gold: num(w.gold), collected: w.collected === true }
      : null;
  return rows.length ? { rows, lastWeek: num(r.last_week_mine), reward } : null;
}

/** "1st", "2nd", "3rd", "4th", … "11th", "12th", "13th". */
export function ordinal(n: number): string {
  const end = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${end}`;
}

/** Your week against your last: the words under your row. */
export function leagueVsLast(xp: number, lastWeek: number): string {
  if (xp > lastWeek) return `${xp - lastWeek} XP ahead of last week (${lastWeek} XP)`;
  if (xp === lastWeek) return `Level with last week (${lastWeek} XP)`;
  return `${lastWeek - xp} XP behind last week (${lastWeek} XP) so far`;
}

export function readGift(raw: unknown): Gift | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'number' || typeof r.from !== 'string' || typeof r.item !== 'string') {
    return null;
  }
  const name = typeof r.name === 'string' ? r.name.slice(0, 40).trim() : '';
  const day = typeof r.day === 'string' && DAY.test(r.day) ? r.day : '';
  return { id: r.id, from: r.from, name: name || 'A traveler', item: r.item, day };
}

/** What each quest asks, in words; a quest the app doesn't know yet still reads sensibly. */
const QUEST_LINES: Record<string, (target: number) => string> = {
  'together-minutes': (t) => `Learn for ${t} minutes between you`,
  'together-hours': (t) => `Learn for ${t / 60} hours between you`,
  'inn-talk': (t) => `Have ${t} chats at the inn between you`,
  'rush-rounds': (t) => `Finish ${t} callsign rushes between you`,
  // The keeper's sample quest (#1216): never collectable.
  sample: (t) => `A sample quest: learn for ${t} minutes between you`,
};

export function questLine(q: Pick<FellowshipQuest, 'id' | 'metric' | 'target'>): string {
  const line = QUEST_LINES[q.id];
  if (line) return line(q.target);
  return q.metric === 'minutes'
    ? `Learn for ${q.target} minutes between you`
    : `Reach ${q.target} together`;
}

/** The unit for "12 of 300 …". */
export const questUnit = (q: Pick<FellowshipQuest, 'metric'>) =>
  q.metric === 'minutes' ? 'minutes' : 'done';

const PROBLEMS: readonly TogetherProblem[] = [
  'not-friends',
  'not-for-sale',
  'owned',
  'gold',
  'daily-limit',
  'not-done',
  'not-helped',
  'collected',
];

export function supabaseTogether(client: Db): TogetherSource {
  const call = async (fn: string, args?: Record<string, unknown>) => {
    const { data, error, status } = await client.rpc(fn, args);
    if (error) {
      // Status 0: the request or its answer was lost, so it may have been done (#1305).
      if (status === 0) throw new Unreachable(`Fellowship ${fn}: ${error.message}`);
      const hint = (error as { hint?: string }).hint;
      throw new TogetherError(PROBLEMS.find((p) => p === hint) ?? 'failed');
    }
    return data as unknown;
  };
  /** The purse a call left: an odd answer is a failure, not a purse of 0 (review, 2026-11-19). */
  const purse = (v: unknown) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new TogetherError('failed');
    return v;
  };
  return {
    quest: async () => readQuest(await call('fellowship_quest')),
    league: async () => readLeague(await call('fellowship_league')),
    collect: async () => purse(await call('collect_fellowship_quest')),
    collectLeague: async () => purse(await call('collect_league_reward')),
    give: async (friendId, item) =>
      purse(await call('give_item', { p_friend: friendId, p_item: item })),
    gifts: async () => {
      const raw = await call('my_gifts');
      return Array.isArray(raw) ? raw.map(readGift).filter((g): g is Gift => g !== null) : [];
    },
  };
}

/** What to say when a gift couldn't be given. */
export function giftProblem(e: unknown, friend: string, purseRead = false): string {
  // No list of gifts sent can be read, so only the purse can say whether it was paid (#1418).
  if (e instanceof Unreachable)
    return purseRead
      ? 'No answer came. The gold in your purse shows whether it was paid.'
      : NO_ANSWER;
  const p = e instanceof TogetherError ? e.problem : 'failed';
  switch (p) {
    case 'sample':
      return `${friend} is only a sample, so nothing was sent or paid.`;
    case 'owned':
      return `${friend} already has it.`;
    case 'gold':
      return 'Not enough gold yet.';
    case 'daily-limit':
      return 'That’s three gifts today. More tomorrow.';
    case 'not-for-sale':
      return 'That’s gone; the stall has new wares today.';
    case 'not-friends':
      return `${friend} isn’t in your Fellowship any more.`;
    default:
      return 'The gift couldn’t be sent. Try again in a moment.';
  }
}
