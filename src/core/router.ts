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
// The browser's Back or Forward: where that left from isn't known.
if (typeof window !== 'undefined') window.addEventListener?.('popstate', () => (cameFrom = null));

/** The current path, e.g. "/" or "/signal-tower". */
export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

/** The current query, e.g. "?view=corner". */
export function useSearch(): string {
  return useSyncExternalStore(subscribe, () => window.location.search);
}

/**
 * Goes to `to` as a new history entry, so the back button returns. `replace` takes the current
 * entry's place instead; `state` stays with the entry, a reload included.
 */
export function navigate(to: string, { replace = false, state = null as unknown } = {}) {
  if (to === window.location.pathname + window.location.search) return;
  cameFrom = window.location.pathname;
  window.history[replace ? 'replaceState' : 'pushState'](state, '', to);
  window.dispatchEvent(new Event(NAVIGATE));
}
