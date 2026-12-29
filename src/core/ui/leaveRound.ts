// A hall's station with a round under way asks before it is dropped (#1416), as Your House does:
// the first Back says so on the page, a second one leaves. Screens say `useRound`; the hall draws
// `<LeaveRound />` once, and its way back asks `staysInRound` (the browser's Back asks by itself).
import { useLayoutEffect, useSyncExternalStore } from 'react';

let rounds = 0;
const watchers = new Set<() => void>();
const count = (by: number) => {
  rounds += by;
  watchers.forEach((told) => told());
};

/** Says that leaving now would lose something: an answer given, and no result yet. */
export function useRound(underWay: boolean) {
  useLayoutEffect(() => {
    if (!underWay) return;
    count(1);
    return () => count(-1);
  }, [underWay]);
}

const watch = (told: () => void) => {
  watchers.add(told);
  return () => void watchers.delete(told);
};
export const useAnyRound = () => useSyncExternalStore(watch, () => rounds > 0);

type Ask = (at?: number) => boolean;
let asking: { ask: Ask; drop: () => void } | null = null;
/** For the way back on the screen: true when the player has just been asked, so stay. */
export const staysInRound: Ask = (at) => {
  if (!asking) return false;
  if (asking.ask(at)) return true;
  // The caller leaves by its own step: the round must not ask that one too, and step again.
  asking.drop();
  return false;
};

/** One round's question, until `playOn` takes it back. `shown` draws or clears the line, `drop`
 *  lets go of the round as the way back on the screen leaves it. */
export function question(shown: (asked: boolean) => void, drop: () => void = () => {}) {
  let since: number | null = null;
  const ask = (at = performance.now()) => {
    // A double tap is one press.
    if (since !== null) return at - since < 500;
    since = at;
    shown(true);
    return true;
  };
  const playOn = () => {
    since = null;
    shown(false);
  };
  const mine = { ask, drop };
  asking = mine;
  const done = () => {
    if (asking === mine) asking = null;
  };
  return { ask, playOn, done };
}

/** Whether a key plays on: not one that moves about, or is part of the browser's own Back. */
export const playsOn = (e: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean }) =>
  !e.altKey &&
  !e.ctrlKey &&
  !e.metaKey &&
  (e.key.length === 1 || /^(Enter|Backspace)$/.test(e.key));
