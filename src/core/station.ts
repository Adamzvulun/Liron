// A hall's open station is a history entry of its own (#1385, ADR 0026), so the browser's Back
// returns to the hall. The entry keeps the hall's address: only `history.state` tells them apart.
// Behind a marked entry is always its hall, which is what lets both ways back be one `back()`.
// A room opened by `visit` is one entry further up (`over`): behind it is the station it was opened
// from (the journey, #1532), so Back goes there and the way to the hall is two.
import { useCallback, useEffect, useRef, useState } from 'react';
import { cameFrom } from './router.ts';

/** `here`: the station of an entry with no mark, opened by its address from a page of ours. */
type Entry = { station?: string; over?: boolean; here?: string } | null;
/** So that coming back to it, as a window over it closes (#1555), finds the station again. */
const note = (here: string) =>
  window.history.replaceState({ ...(window.history.state as object), here }, '');
const marked = () => (window.history.state as Entry)?.station;
const isOver = () => (window.history.state as Entry)?.over === true;

/**
 * Loaded on this address with nothing of ours behind: not a reload, and either the tab’s first
 * entry (a link opened in a new tab keeps our referrer) or come from somewhere else.
 */
const nothingOfOursBefore = () =>
  cameFrom === undefined && // still on the entry the page was loaded on
  (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)
    ?.type === 'navigate' &&
  (window.history.length === 1 || !document.referrer.startsWith(`${window.location.origin}/`));

/**
 * The hall's view. `opened` is what `?open=` asked for; `roomOf` says which room a station is in.
 * `left` is the station last open (its sign takes the focus), `room` the one the hall shows.
 */
export function useStation<V extends string, R extends string>(
  opened: V | 'hall',
  doors: readonly V[],
  roomOf: (view: V | 'hall') => R | undefined,
) {
  const [view, setView] = useState<V | 'hall'>(opened);
  const at = useRef(view);
  const [room, setRoom] = useState<R | null>(() => roomOf(opened) ?? null);
  const [seen, setSeen] = useState(view);
  const [left, setLeft] = useState(view);
  if (view !== seen) {
    setSeen(view);
    if (view !== 'hall') {
      setLeft(view);
      setRoom((was) => roomOf(view) ?? was);
    }
  }

  const show = useCallback((door: V | 'hall') => {
    const { pathname, search } = window.location;
    if (door === 'hall') {
      if (marked() && at.current !== 'hall') window.history.go(isOver() ? -2 : -1);
      // Opened by its address from a page of ours: the hall takes the station's entry.
      else if (search) window.history.replaceState(null, '', pathname);
    } else if (marked())
      window.history.replaceState({ station: door, ...(isOver() && { over: true }) }, '');
    else if (at.current === 'hall') window.history.pushState({ station: door }, '');
    else note(door);
    at.current = door;
    setView(door);
  }, []);

  /** Opens a room on top of the station open now. */
  const visit = useCallback((door: V) => {
    window.history.pushState({ station: door, over: true }, '');
    at.current = door;
    setView(door);
  }, []);

  const arrived = useRef(false);
  useEffect(() => {
    const path = window.location.pathname;
    const onPop = () => {
      if (window.location.pathname !== path) return;
      const here = marked() ?? (window.history.state as Entry)?.here;
      at.current = doors.find((d) => d === here) ?? 'hall';
      setView(at.current);
    };
    window.addEventListener('popstate', onPop);
    // Once: StrictMode runs effects twice, and a second back() would leave the hall.
    if (!arrived.current) {
      arrived.current = true;
      const { pathname, search } = window.location;
      // A station's entry met as the page shows the hall (a reload): one back, to the hall's own,
      // or from a room visited on top of a station, to that station.
      if (marked() && opened === 'hall') window.history.back();
      else if (!marked() && opened !== 'hall' && nothingOfOursBefore()) {
        window.history.replaceState(null, '', pathname);
        window.history.pushState({ station: opened }, '', pathname + search);
      } else if (!marked() && opened !== 'hall') note(opened);
    }
    return () => window.removeEventListener('popstate', onPop);
  }, [doors, opened]);

  return { view, show, visit, over: view !== 'hall' && isOver(), room, setRoom, left };
}
