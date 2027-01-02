import type { ReviewGrade, SessionEvent, SessionReport } from '../subject.ts';
import type { Marks } from './store.ts';

// What hasn't reached the database yet, kept on the device for one account (#1698), so closing
// the page loses nothing. It is read back as untrusted input, with saveSession's own limits.

const keyOf = (owner: string) => `waymark-unsaved:${owner}`;

export interface Kept {
  /** The session's id: the database applies it once, however often it's sent (ADR 0031). */
  id: string;
  subject: string;
  /** How often the database has refused it. */
  refused: number;
  /** None for a saved state alone. */
  round?: {
    reviews: NonNullable<SessionReport<object>['reviews']>;
    results: NonNullable<SessionReport<object>['results']>;
    events: readonly SessionEvent[];
    xp: number;
    minutes: number;
    at: Date;
  };
  state?: Record<string, unknown>;
  /** The marks `state` was built on: the database writes it only over one of them. */
  on?: Marks;
}

/** A `uuid[]` as the database takes it, a null in it for a state without a mark. */
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const MAX_MARKS = 1000;

// By hand: the first load has no zod (#1611).
type Check = (v: unknown) => boolean;
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const slug: Check = (v) => typeof v === 'string' && /^[a-z0-9-]{1,64}$/.test(v);
const itemId: Check = (v) => typeof v === 'string' && v.length >= 1 && v.length <= 128;
const num = (v: unknown, min: number, max: number) => typeof v === 'number' && v >= min && v <= max;
const whole = (v: unknown, min: number, max: number) => Number.isInteger(v) && num(v, min, max);
const list = (v: unknown, max: number, each: (x: Record<string, unknown>) => boolean) =>
  Array.isArray(v) && v.length <= max && v.every((x) => isObject(x) && each(x));
const GRADES: unknown[] = ['again', 'hard', 'good', 'easy'] satisfies ReviewGrade[];

/** A kept round, its date made a Date again; null if it isn't one. */
function readRound(r: unknown): Kept['round'] | null {
  if (!isObject(r)) return null;
  const at = new Date(typeof r.at === 'string' ? r.at : NaN);
  const ok =
    list(r.reviews, 200, (x) => itemId(x.itemId) && GRADES.includes(x.grade)) &&
    list(
      r.results,
      200,
      (x) =>
        slug(x.skill) &&
        itemId(x.itemId) &&
        num(x.score, 0, 1) &&
        (x.itemSeed === undefined || num(x.itemSeed, -4999.999, 4999.999)),
    ) &&
    list(r.events, 50, (x) => slug(x.kind) && (x.count === undefined || whole(x.count, 1, 100))) &&
    whole(r.xp, 0, 10_000) &&
    num(r.minutes, 0, Number.MAX_VALUE) &&
    !Number.isNaN(at.getTime());
  return ok ? { ...(r as NonNullable<Kept['round']>), at } : null;
}

/** An entry as it was written; null for anything else. */
function readEntry(e: unknown): Kept | null {
  if (!isObject(e) || !itemId(e.id) || !slug(e.subject) || !whole(e.refused, 0, 100)) return null;
  const round = e.round === undefined ? undefined : readRound(e.round);
  if (round === null) return null;
  if (e.state !== undefined && !isObject(e.state)) return null;
  const on = e.on;
  const mark: Check = (x) => x === null || (typeof x === 'string' && UUID.test(x));
  if (on !== undefined && !(Array.isArray(on) && on.length <= MAX_MARKS && on.every(mark)))
    return null;
  const { id, subject, refused, state } = e as unknown as Kept;
  return {
    id,
    subject,
    refused,
    ...(round && { round }),
    ...(state !== undefined && { state }),
    ...(on !== undefined && { on: on as Marks }),
  };
}

/** What is kept for `owner`; null if the browser won't say. Damaged entries are removed. */
export function readKept(owner: string): Kept[] | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(keyOf(owner));
  } catch (e) {
    console.error('Waymark: what is kept on this device can’t be read', e);
    return null;
  }
  if (raw === null) return [];
  let found: unknown[] = [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) found = parsed;
  } catch (e) {
    console.error('Waymark: what was kept on this device is damaged', e);
  }
  const good = found.map(readEntry).filter((e) => e !== null);
  if (!good.length || good.length < found.length) write(owner, good);
  return good;
}

function write(owner: string, list: Kept[]): boolean {
  try {
    if (list.length) localStorage.setItem(keyOf(owner), JSON.stringify(list));
    else localStorage.removeItem(keyOf(owner));
    return true;
  } catch (e) {
    console.error('Waymark: keeping unsaved work on this device failed', e);
    return false;
  }
}

/**
 * Changes what is kept, read again first, so another subject's or tab's entries stay.
 * shortcut: no Web Lock, as nothing waits between the read and the write; take one if a kept
 * entry is ever seen lost between two tabs.
 */
export function changeKept(owner: string, change: (list: Kept[]) => Kept[]): boolean {
  const list = readKept(owner);
  return list !== null && write(owner, change(list));
}

/** Signing out and deleting the account remove what was kept for it. */
export function forgetKept(owner: string): void {
  write(owner, []);
}

/** Whether a round with practice time waits here: it counts on the day it is saved (#1912). */
export const roundWaits = (owner: string) =>
  readKept(owner)?.some((e) => (e.round?.minutes ?? 0) > 0) ?? false;
