import { useEffect } from 'react';

/** How long and how far a second tap still belongs to the first: a finger's double tap. */
const WITHIN_MS = 500;
const WITHIN_PX = 40;

/**
 * The second half of a double tap answers nothing (#1217): "Next" goes away under the finger and a
 * new question's answer stands where it was. Only an answer is held back, and only on the same spot
 * right after a press whose button is gone: a quick answer elsewhere, quick paging with "Next" and
 * the keyboard are not. A button that answers is an `.arabic__choice` or stands in `[data-answers]`.
 * `event.detail` can't say this: on a touch screen it doesn't count taps reliably.
 */
export function useNoDoubleTap() {
  useEffect(() => {
    let last: { target: Node; at: number; x: number; y: number } | null = null;
    const onClick = (e: MouseEvent) => {
      // A click from the keyboard has no taps to count.
      if (e.detail === 0 || !(e.target instanceof Node)) return;
      if (
        last &&
        !last.target.isConnected &&
        e.target instanceof Element &&
        e.target.closest('.arabic__choice, [data-answers]') &&
        e.timeStamp - last.at < WITHIN_MS &&
        Math.hypot(e.clientX - last.x, e.clientY - last.y) < WITHIN_PX
      ) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      last = { target: e.target, at: e.timeStamp, x: e.clientX, y: e.clientY };
    };
    // Before React hears it.
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, []);
}
