import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * A result has stood this long: what comes now is late. About a second, so that an ordinary save’s
 * answer on a phone still takes its place above the screen’s own button.
 */
export const STOOD_MS = 1000;

/** The end of the result `mark` is in: below everything there is to press. */
export function endOf(mark: Element) {
  let at: Element | null = mark.parentElement;
  // Not inside a row of buttons, which centers them again, nor above a card with more to press
  // (the Koch run’s review under its score). The Koch score card is never the end: what came late
  // inside it would push the review, with letters to tap or none.
  const above = (el: Element) => {
    for (let s = el.nextElementSibling; s; s = s.nextElementSibling)
      if (s.matches('button, a[href]') || s.querySelector('button, a[href], input, summary'))
        return true;
    return false;
  };
  while (at && !at.matches('section') && (at.matches('.lesson__actions, .is-koch') || above(at)))
    at = at.parentElement;
  return at;
}

/** Is the end a card? Then the contract’s line, not yet said, can go there too. */
export const isCard = (end: Element) => end.matches('.lesson__card');

/**
 * Where what arrives late on a result goes, so that nothing pressable moves (#1412): null while
 * there is no need, because it `arrived` in time.
 */
export function useBelow(mark: RefObject<Element | null>, arrived: () => boolean) {
  const [below, setBelow] = useState<Element | null>(null);
  const there = useRef(arrived);
  useEffect(() => {
    there.current = arrived;
  });
  useEffect(() => {
    const wait = setTimeout(() => {
      if (!there.current() && mark.current) setBelow(endOf(mark.current));
    }, STOOD_MS);
    return () => clearTimeout(wait);
  }, [mark]);
  return below;
}
