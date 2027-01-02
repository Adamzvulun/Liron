// When it is night in your house (#1958): after sunset, by the device’s own clock. Waymark never
// asks where you are, so sunset is 7 pm and dawn is 6 am.
import { useEffect, useState } from 'react';

const SUNSET = 19;
const DAWN = 6;

export const isNight = (at: Date) => at.getHours() >= SUNSET || at.getHours() < DAWN;

/**
 * “Tonight” is the night that is on, until 6 am, and after that the one to come. Its moon is taken
 * at the midnight in its middle.
 */
export const tonight = (now: Date) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + (now.getHours() < 6 ? 0 : 1));

/**
 * Calls `tell` now, then as each minute begins, while the tab is shown, and at once when it comes
 * back. Never a long wait: a timer set for hours ahead fires late after the device has slept.
 * Returns how to stop.
 */
export function watchMinutes(tell: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    clearTimeout(timer);
    tell();
    if (!document.hidden) timer = setTimeout(look, 60_000 - (Date.now() % 60_000));
  };
  const shownOrHidden = () => (document.hidden ? clearTimeout(timer) : look());
  document.addEventListener('visibilitychange', shownOrHidden);
  look();
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', shownOrHidden);
  };
}

/** `read` of the time now, kept current. Pass a function that stays the same between renders. */
export function useMinutely<T>(read: (now: Date) => T): T {
  const [value, setValue] = useState(() => read(new Date()));
  useEffect(() => watchMinutes(() => setValue(read(new Date()))), [read]);
  return value;
}

export const useNight = (): boolean => useMinutely(isNight);
