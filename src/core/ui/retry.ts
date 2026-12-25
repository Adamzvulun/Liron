import { createContext, useCallback, useContext, useState } from 'react';
import { isLost, moveFocus, screenSpot } from './screenFocus.ts';

// The part of “Try again” (#1311) that isn't drawn; the card and its boundary are in FailedCard.tsx.

/** `key` mounts the screen afresh; `tries` counts the presses, from 0 again once `worked` is called. */
export function useTries() {
  const [{ key, tries }, set] = useState({ key: 0, tries: 0 });
  const again = useCallback(() => set((s) => ({ key: s.key + 1, tries: s.tries + 1 })), []);
  const worked = useCallback(() => set((s) => (s.tries ? { ...s, tries: 0 } : s)), []);
  return { key, tries, again, worked };
}

type Tries = Pick<ReturnType<typeof useTries>, 'tries' | 'again' | 'worked'>;

export const Retry = createContext<Tries>({ tries: 0, again: () => {}, worked: () => {} });

export const useRetry = () => useContext(Retry);

/** The pressed button is gone: the focus waits on the waiting line, then goes to what came. */
export function holdPlace() {
  const settle = () => {
    const to =
      screenSpot() ?? document.querySelector('.arena h2') ?? document.querySelector('.arena');
    if (to) watch.disconnect();
    if (isLost(document.activeElement))
      moveFocus(to ?? document.querySelector('.lesson__loading, .arabic__loading, .arena__note'));
  };
  const watch = new MutationObserver(settle);
  watch.observe(document.body, { childList: true, subtree: true, attributeFilter: ['class'] });
  settle();
  return () => watch.disconnect();
}
