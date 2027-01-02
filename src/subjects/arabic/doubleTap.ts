import { useEffect, type ReactNode } from 'react';

/** How long and how far a second tap still belongs to the first: a finger's double tap. */
const WITHIN_MS = 500;
const WITHIN_PX = 40;

type Press = { target: Node; answer: boolean; at: number; x: number; y: number };
let last: Press | null = null;

/** Is this press on the spot, and right after a click, of a button that is gone? */
export const isSecondTap = (e: { timeStamp: number; clientX: number; clientY: number }) =>
  !!last &&
  !last.answer &&
  !last.target.isConnected &&
  e.timeStamp - last.at < WITHIN_MS &&
  Math.hypot(e.clientX - last.x, e.clientY - last.y) < WITHIN_PX;

/**
 * The second half of a double tap on "Next" answers nothing (#1217): "Next" goes away under the
 * finger and a new question's answer stands where it was. Only an answer, "Skip it" (`[data-skip]`)
 * and a button in `[data-held]` are held back, and only on the same spot right after a press on a
 * button that was no answer and is gone: quick answers in a row ("Close enough"), quick paging with
 * "Next" and the keyboard are not held here (the letter lessons’ Meet cards hold their own,
 * ScriptLesson.tsx). A button that answers is an `.arabic__choice` or stands in
 * `[data-answers]`. The other two are no answers, so the second tap after their own press is held
 * too: `[data-held]` is for a row that comes back under the finger when asking again fails at once
 * (#1410), and for the writing pad’s buttons and verdict, which move under it when “Check” goes
 * (#1916).
 * `event.detail` can't say this: on a touch screen it doesn't count taps reliably.
 */
export function useNoDoubleTap() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      // A click from the keyboard has no taps to count.
      if (e.detail === 0 || !(e.target instanceof Element)) return;
      const answer = !!e.target.closest('.arabic__choice, [data-answers]');
      // “Skip it” is held back too: a double tap would leave two questions out (#1373).
      if ((answer || e.target.closest('[data-skip], [data-held]')) && isSecondTap(e)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      last = { target: e.target, answer, at: e.timeStamp, x: e.clientX, y: e.clientY };
    };
    // Before React hears it.
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, []);
}

/** The hall's guard, for a room drawn outside it (open.tsx). */
export function NoDoubleTap({ children }: { children: ReactNode }) {
  useNoDoubleTap();
  return children;
}
