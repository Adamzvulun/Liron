import { useCallback, useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { cameFrom } from '../router.ts';

/** How long after the wares are first seen no price takes a tap or click (#1695). */
const FIRST_LOOK_MS = 1000;

/**
 * Whether a tap or click is to be ignored. For a moment after a press moves what is on the screen
 * none lands at all: the second of a double tap would press whatever came under the finger, even a
 * Buy. Each one ignored in that moment starts it again. Keys (`detail` 0) work at once.
 */
export function ignoredTap(
  e: { detail: number; timeStamp: number; target: unknown },
  at: { moved: { current: number }; seen: { current: number } },
) {
  if (e.detail === 0) return false;
  if (e.timeStamp - at.moved.current < 400) {
    at.moved.current = e.timeStamp;
    return true;
  }
  // For the first second the stall is seen no price takes a press.
  return (
    e.timeStamp - at.seen.current < FIRST_LOOK_MS &&
    !!(e.target as Element).closest('.market__buy, .bet__put')
  );
}

/** The Market’s guards against hurried hands, for each list of things with a price. */
export function useTapGuard(out: boolean) {
  // When a press last moved the wares, or was ignored.
  const moved = useRef(-Infinity);
  // When the wares were first drawn for a player who got here by a press: a slow second tap on the
  // Market’s sign lands on a price (#1695). A page opened at this address had no first tap.
  const seen = useRef(-Infinity);
  useLayoutEffect(() => {
    if (out && cameFrom !== undefined) seen.current = performance.now();
  }, [out]);
  /** Something moved under the finger: taps wait a moment. */
  const move = useCallback((at = performance.now()) => {
    moved.current = at;
  }, []);
  return {
    move,
    list: {
      // A held Enter is one press: the shield's Buy stays on, and would buy the next one.
      onKeyDownCapture: (e: KeyboardEvent) => e.key === 'Enter' && e.repeat && e.preventDefault(),
      onClickCapture: (e: MouseEvent) => {
        if (!ignoredTap(e, { moved, seen })) return;
        e.preventDefault();
        e.stopPropagation();
      },
    },
  };
}
