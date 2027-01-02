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
let first: ((e: PopStateEvent) => void) | null = null;
// Registered as the app loads, so ahead of every other listener: each of those may redraw the page.
if (typeof window !== 'undefined')
  window.addEventListener?.('popstate', (e) => {
    const held = holding?.() ?? false;
    undoing = held === 'undoing';
    if (held) return e.stopImmediatePropagation();
    // The browser's Back or Forward: where that left from isn't known.
    cameFrom = null;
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
 * entry's place instead; `state` stays with the entry, a reload included.
 */
export function navigate(to: string, { replace = false, state = null as unknown } = {}) {
  if (to === window.location.pathname + window.location.search) return;
  cameFrom = window.location.pathname;
  window.history[replace ? 'replaceState' : 'pushState'](state, '', to);
  undoing = false;
  window.dispatchEvent(new Event(NAVIGATE));
}
