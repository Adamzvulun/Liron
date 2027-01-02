// Navigation without a library (issue #25, ADR 0026): the browser's history API, and a hook
// that re-renders when the path changes. Waymark has a handful of fixed screens.
import { useSyncExternalStore } from 'react';

const NAVIGATE = 'wm:navigate';

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange);
  window.addEventListener(NAVIGATE, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(NAVIGATE, onChange);
  };
}

/** The path left by the last `navigate`: `undefined` on a page that hasn’t moved yet. */
export let cameFrom: string | null | undefined;
let holding: (() => boolean | 'undoing') | null = null;
/** True while a held Back or Forward is being undone: the hooks keep the entry it left. */
let undoing = false;
let lastPath = '/';
let lastSearch = '';
let lastState: unknown = null;
/** The path the last Back or Forward left: what to return the focus by. */
export let poppedFrom: string | undefined;
/** The sign’s step back is under way: it lands later, and one press is one step. */
let stepping = false;

/** Where `navigate` came from to the entry with this state, kept over a reload; null: nowhere. */
export const fromOf = (state: unknown) => (state as { wmFrom?: string } | null)?.wmFrom ?? null;
let first: ((e: PopStateEvent) => void) | null = null;
// Registered as the app loads, so ahead of every other listener: each of those may redraw the page.
if (typeof window !== 'undefined')
  window.addEventListener?.('popstate', (e) => {
    stepping = false;
    const held = holding?.() ?? false;
    undoing = held === 'undoing';
    if (held) return e.stopImmediatePropagation();
    // The browser's Back or Forward: where that left from isn't known.
    cameFrom = null;
    poppedFrom = lastPath;
    first?.(e);
  });

/**
 * `hear` gets every Back and Forward before any listener that redraws the page, though its file
 * loads later: microtasks run between two listeners, so a redraw’s effects would come first.
 */
export function hearFirst(hear: (e: PopStateEvent) => void) {
  first = hear;
}

/**
 * Asks `hold` about every Back and Forward first: true, and the app never hears of it. 'undoing':
 * nor does a redraw for another reason, until the step that undoes it has landed or a new entry is
 * made.
 */
export function holdBack(hold: () => boolean | 'undoing') {
  holding = hold;
  return () => {
    holding = null;
    undoing = false;
  };
}

/** The current path, e.g. "/" or "/signal-tower". */
export function usePath(): string {
  return useSyncExternalStore(
    subscribe,
    () => (undoing ? lastPath : (lastPath = window.location.pathname)),
    () => '/',
  );
}

/** The current query, e.g. "?view=corner". */
export function useSearch(): string {
  return useSyncExternalStore(subscribe, () =>
    undoing ? lastSearch : (lastSearch = window.location.search),
  );
}

/** The current entry's state; null on an entry that has none. */
export function useHistoryState(): unknown {
  return useSyncExternalStore(
    subscribe,
    () => (undoing ? lastState : (lastState = window.history.state as unknown)),
    () => null,
  );
}

/** A new entry at the same address, for a view over the page that Back should close. */
export function pushEntry(state: unknown) {
  window.history.pushState(state, '');
  // A new entry draws, whatever became of an undoing step: without the Navigation API, one taken
  // the wrong way never lands (Leaving.tsx).
  undoing = false;
  window.dispatchEvent(new Event(NAVIGATE));
}

/**
 * Goes to `to` as a new history entry, so the back button returns. `replace` takes the current
 * entry's place instead; `state` stays with the entry, a reload included, and so does where it
 * was come from (`fromOf`).
 */
export function navigate(to: string, { replace = false, state = null as unknown } = {}) {
  if (to === window.location.pathname + window.location.search) return;
  const from = replace
    ? fromOf(window.history.state)
    : // The hash too: `/house#fellowship` has a window open, so it is not where `/house` leads.
      window.location.pathname + window.location.search + (window.location.hash || '');
  cameFrom = window.location.pathname;
  poppedFrom = undefined;
  window.history[replace ? 'replaceState' : 'pushState'](
    from ? { ...(state as object | null), wmFrom: from } : state,
    '',
    to,
  );
  undoing = false;
  window.dispatchEvent(new Event(NAVIGATE));
}

/**
 * The way back to `to` (#1678): a step back when that is the entry behind, so Back doesn’t reopen
 * what was left. With `takesPlace`, and nothing of ours behind, `to` takes this entry’s place.
 */
export function goUp(to: string, takesPlace = false) {
  if (stepping) return;
  const from = fromOf(window.history.state);
  if (from !== to) return navigate(to, { replace: takesPlace && !from });
  stepping = true;
  window.history.back();
}
