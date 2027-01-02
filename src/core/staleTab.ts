/// <reference types="vite/client" />
import { pageOwner } from './auth/pageAccount.ts';

// A tab left open across a release asks for script files the new release no longer has (#990).
// The screen that needed one reloads the page once, which brings the new release. Only screens
// that can't open without the file ask for this: a file that loads in the middle of a lesson
// (sounds, the review scheduler) carries on without it, so no answers are lost. Where a screen
// can't reload by itself, it asks whether there is a new version, and says so (#1686).

/** When this tab last reloaded itself, in sessionStorage. */
const RELOADED_AT = 'waymark:reloaded-at';
const ONCE_A_MINUTE_MS = 60_000;

/** The errors Vite raised because a script or style file didn't load. */
const missing = new WeakSet<object>();
/** The errors of a page whose code didn't arrive (lazyAgain.tsx). */
export const notLoaded = new WeakSet<object>();
/** What each subject hasn't saved yet, and whether a reload now would lose it (subjectApi.ts). */
const unsent = new Map<() => boolean, { place: string; atRisk: () => boolean }>();

// shortcut: only subjects' saves and `holdUnsaved` hold it; the room, the look, the milestone row and a song's timing
// don't. Register those too if one is ever lost to a reload.
export function holdReloadWhile(
  busy: () => boolean,
  place: string,
  atRisk: () => boolean = busy,
): () => void {
  unsent.set(busy, { place, atRisk });
  // What the device keeps is lost by signing out only, and its lock's name says so (#1698).
  return tellOtherTabs(busy, place, LOCKS, undefined, () => (atRisk() ? '' : ':kept'));
}

// Signing out in one tab loses what the others hold (#1376). A tab holds a Web Lock while it has
// something unsaved: the browser answers for it, also when it is asleep, and frees it when the tab
// closes. A question over BroadcastChannel would get no answer from a sleeping tab.
// shortcut: a browser without Web Locks asks about its own tab only.
const LOCKS = 'waymark:unsaved:';
// A round under way is kept apart: only an emailed link asks about it (#1431).
const ROUNDS = 'waymark:round:';
const thisTab = Math.random().toString(36).slice(2);

/** Takes or drops this tab's lock for one subject; to be called whenever `busy` may have changed. */
function tellOtherTabs(
  busy: () => boolean,
  place: string,
  kind = LOCKS,
  over?: AbortSignal,
  suffix = () => '',
) {
  let drop: (() => void) | null = null;
  let held = '';
  const tell = (hold = busy()) => {
    if (!('locks' in navigator)) return;
    const name = hold ? `${kind}${pageOwner()}:${thisTab}:${place}${suffix()}` : '';
    if (name === held) return;
    held = name;
    const before = drop;
    drop = null;
    if (!name) return before?.();
    const until = new Promise<void>((done) => (drop = done));
    // Async, so a browser that throws on asking rejects like one that refuses: the save goes on.
    const ask = async () => navigator.locks.request(name, { mode: 'shared' }, () => until);
    ask().catch((e: unknown) =>
      console.error('Waymark: other tabs weren’t told of unsaved work', e),
    );
    // Only now, so the other tabs never see neither.
    before?.();
  };
  // A page kept for the Back button isn't an open tab, and a held lock would stop it being kept.
  const hide = () => tell(false);
  const show = () => tell();
  globalThis.window?.addEventListener?.('pagehide', hide);
  globalThis.window?.addEventListener?.('pageshow', show);
  over?.addEventListener('abort', () => {
    tell(false);
    globalThis.window?.removeEventListener?.('pagehide', hide);
    globalThis.window?.removeEventListener?.('pageshow', show);
  });
  return () => tell();
}

/** Marks a round under way in this tab, until the returned function is called. */
export function holdRound(place: string): () => void {
  const round = new AbortController();
  tellOtherTabs(() => true, place, ROUNDS, round.signal)();
  return () => round.abort();
}

/** How long a way out waits to hear about other tabs: it may never be answered. */
const ASK_MS = 1000;

/**
 * The places where other tabs hold one of `kinds` for `owner`; `unanswered` if the browser can't
 * say. Which tabs hold them goes into `tabs`: two can hold the same place.
 */
async function elsewhere(
  owner: string,
  kinds: string[],
  unanswered: string[],
  tabs?: Set<string>,
  atRiskOnly = false,
): Promise<string[]> {
  if (!('locks' in navigator)) return [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<LockManagerSnapshot>((done) => {
      timer = setTimeout(() => {
        console.error('Waymark: no answer about other tabs');
        done({});
      }, ASK_MS);
    });
    const { held } = await Promise.race([navigator.locks.query(), late]);
    if (!held) return unanswered;
    const ours = kinds.map((kind) => `${kind}${owner}:`);
    const places = held.flatMap(({ name = '' }) => {
      const start = ours.find((o) => name.startsWith(o));
      const [tab, place, kept] = start ? name.slice(start.length).split(':') : [];
      if (!tab || !place || tab === thisTab || (atRiskOnly && kept)) return [];
      tabs?.add(tab);
      return [place];
    });
    return [...new Set(places)];
  } catch (e) {
    console.error('Waymark: couldn’t ask about other tabs', e);
    return unanswered;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The places where other open tabs of this account hold something unsaved; with `atRiskOnly`, what
 * the device doesn't keep.
 */
export const unsentElsewhere = (tabs?: Set<string>, atRiskOnly = false) =>
  elsewhere(pageOwner(), [LOCKS], [], tabs, atRiskOnly);

/**
 * What an emailed link for another account would lose of `owner`'s (#1431): unsaved work the
 * device doesn't keep, and rounds under way. `unanswered` is returned when the browser can't say.
 */
export const workElsewhere = (owner: string, unanswered: string[] = [], tabs?: Set<string>) =>
  elsewhere(owner, [LOCKS, ROUNDS], unanswered, tabs, true);

/** The places with something unsaved, which signing out would lose. */
export const unsentPlaces = () =>
  [...unsent].filter(([busy]) => busy()).map(([, { place }]) => place);

/** The places where a reload now would lose something: what is kept on the device isn't (#1698). */
export const atRiskPlaces = () =>
  [...unsent.values()].filter(({ atRisk }) => atRisk()).map(({ place }) => place);

/** Whether a reload now would lose something. */
export const unsentWork = () => atRiskPlaces().length > 0;

export function watchForMissingFiles(): void {
  window.addEventListener('vite:preloadError', (e) => missing.add(e.payload));
}

/** Whether `error` is a file that didn't load, on a connection: a new release may be why. */
export function filesMissing(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !navigator.onLine) return false;
  return missing.has(error) || notLoaded.has(error);
}

/** Set once this page has asked to be reloaded: a second failure waits for that too. */
let leaving = false;

/**
 * Reloads the page if `error` is a file that didn't load. Not a second time within a minute (the
 * file is really gone), nor offline, nor while a save is still on its way. Says whether a reload
 * is on its way.
 */
export function reloadIfStale(error: unknown): boolean {
  if (!filesMissing(error) || unsentWork()) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) < ONCE_A_MINUTE_MS) return leaving;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
  } catch {
    // Without storage nothing would stop a loop of reloads.
    return false;
  }
  leaving = true;
  window.location.reload();
  return true;
}

/** The app's own script, whose name changes with each release that changes the app. */
const MAIN = /\/assets\/main-[\w-]+\.js/;
/** How long the newest page is waited for. */
const ASK_VERSION_MS = 5000;

/** Whether the server's page now names another script than this one runs. No answer: no. */
async function newVersionOut(): Promise<boolean> {
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), ASK_VERSION_MS);
  try {
    const src = document.querySelector('script[src*="/assets/main-"]')?.getAttribute('src');
    const running = MAIN.exec(src ?? '')?.[0];
    const answer = await fetch('/', { cache: 'no-store', signal: limit.signal });
    const served = answer.ok ? MAIN.exec(await answer.text())?.[0] : undefined;
    return !!running && !!served && served !== running && navigator.onLine;
  } catch (e) {
    console.warn('Waymark: couldn’t ask for the newest version', e);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * For a screen that can't open because a file didn't load: reloads, and then never resolves, so
 * the screen waits; else resolves to whether there is a new version to tell the player of.
 */
export async function reloadOrAsk(error: unknown): Promise<boolean> {
  if (reloadIfStale(error)) return new Promise<never>(() => {});
  return newVersionOut();
}
