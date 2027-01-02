import type { Session } from '@supabase/auth-js';
import { claimOf, isDropped, isSwitching, signedInId, type AccountClient } from './accounts.ts';
import { needsNewPassword } from './config.ts';
import { noteSwitchedUnder } from './passwordWish.ts';

// A page is for one account for as long as it lives (#1142). What it has read, and what waits to
// be saved, is that account's, so under another one it sends nothing and starts afresh.

let owner = '';
/** This page's account; '' until it has one. */
export const pageOwner = () => owner;
const waiting: (() => void)[] = [];
/** Calls `run` once the page has its account, at once if it has. */
export function onceOwned(run: () => void): void {
  if (owner) run();
  else waiting.push(run);
}
/** True once the device has another account than this page's: the page can save nothing more. */
let behind = false;
export const leftBehind = () => behind;

/** The subject whose round this page couldn't save for that reason; '' for none. */
let lost = '';
const watchers = new Set<() => void>();
export const lostRound = () => lost;
export function tellLost(subject: string): void {
  lost = subject;
  watchers.forEach((tell) => tell());
}
export function watchLost(tell: () => void): () => void {
  watchers.add(tell);
  return () => void watchers.delete(tell);
}

/**
 * Whether `userId` is the account of this page: the first one it is asked about. For any other
 * the page starts afresh, unless its own switch is running, which reloads by itself.
 */
export function isPageAccount(userId: string): boolean {
  if (!owner && userId) {
    owner = userId;
    waiting.splice(0).forEach((run) => run());
  }
  if (userId === owner) return true;
  if (!isSwitching()) {
    behind = true;
    noteSwitchedUnder();
    window.location.assign('/');
  }
  return false;
}

/** Whether `userId` is this page's account, or the page has none yet. Claims and reloads nothing. */
export const isOwn = (userId: string) => !owner || userId === owner;

/**
 * The stored sign-in, for what doesn't go through `pageFetch` (our own functions, live lines):
 * null when it is another account's. Unlike `isPageAccount`, asking claims and reloads nothing.
 */
export async function ownSession(client: AccountClient): Promise<Session | null> {
  const { session } = (await client.auth.getSession()).data;
  return session && isOwn(session.user.id) ? session : null;
}

/** The account a request is signed for; '' for a key that names none. */
const signedFor = (headers: HeadersInit | undefined) =>
  claimOf(new Headers(headers).get('Authorization') ?? '', 'sub');

/**
 * The account of an emailed link for somebody other than the one signed in on this device, which
 * may have to wait (#1431); '' for any other address.
 */
export function linkForAnother(hash: string): string {
  if (!needsNewPassword(hash)) return '';
  const link = claimOf(new URLSearchParams(hash.slice(1)).get('access_token') ?? '', 'sub');
  const here = signedInId();
  return here && link !== here ? link : '';
}

/**
 * The `fetch` of the one Supabase client: every read and write goes through here, so none leaves
 * signed for another account, also before the page has heard of the change. Only reading who a
 * token is (`GET /auth/…`, which a switch does) and ending a switch's dropped sign-in are let
 * through.
 */
export const pageFetch: typeof fetch = async (input, init) => {
  const sub = owner && signedFor(init?.headers);
  const reads = (init?.method ?? 'GET') === 'GET' && String(input).includes('/auth/v1/');
  const ends =
    String(input).includes('/auth/v1/logout?scope=local') &&
    isDropped(new Headers(init?.headers).get('Authorization'));
  if (sub && !reads && !ends && !isPageAccount(sub))
    throw new Error('This page is for another account');
  return fetch(input, init);
};
