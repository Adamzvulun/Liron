/// <reference types="vite/client" />
// A tab left open across a release asks for script files the new release no longer has (#990).
// The screen that needed one reloads the page once, which brings the new release. Only screens
// that can't open without the file ask for this: a file that loads in the middle of a lesson
// (sounds, the review scheduler) carries on without it, so no answers are lost.

/** When this tab last reloaded itself, in sessionStorage. */
const RELOADED_AT = 'waymark:reloaded-at';
const ONCE_A_MINUTE_MS = 60_000;

/** The errors Vite raised because a script or style file didn't load. */
const missing = new WeakSet<object>();
/** Says whether something would be lost by a reload now, one per subject (subjectApi.ts). */
const unsent = new Map<() => boolean, string>();

// shortcut: only subjects' saves hold it; the room, the look, the milestone row and a song's timing
// don't. Register those too if one is ever lost to a reload.
export function holdReloadWhile(busy: () => boolean, place: string): void {
  unsent.set(busy, place);
}

/** The places where a reload now would lose something. */
export const unsentPlaces = () => [...unsent].filter(([busy]) => busy()).map(([, place]) => place);

/** Whether a reload now would lose something. */
export const unsentWork = () => unsentPlaces().length > 0;

export function watchForMissingFiles(): void {
  window.addEventListener('vite:preloadError', (e) => missing.add(e.payload));
}

/**
 * Reloads the page if `error` is a file that didn't load. Not a second time within a minute (the
 * file is really gone), nor offline, nor while a save is still on its way.
 */
export function reloadIfStale(error: unknown): void {
  if (typeof error !== 'object' || error === null || !missing.has(error)) return;
  if (!navigator.onLine || unsentWork()) return;
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) < ONCE_A_MINUTE_MS) return;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
  } catch {
    // Without storage nothing would stop a loop of reloads.
    return;
  }
  window.location.reload();
}
