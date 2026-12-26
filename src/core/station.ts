// A hall's open station is a history entry of its own (#1385, ADR 0026), so the browser's Back
// returns to the hall. The entry keeps the hall's address: only `history.state` tells them apart.
// Behind a marked entry is always its hall, which is what lets both ways back be one `back()`.
import { useCallback, useEffect, useRef, useState } from 'react';
import { cameFrom } from './router.ts';

const marked = () => (window.history.state as { station?: string } | null)?.station;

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
      if (marked() && at.current !== 'hall') window.history.back();
      // Opened by its address from a page of ours: the hall takes the station's entry.
      else if (search) window.history.replaceState(null, '', pathname);
    } else if (marked()) window.history.replaceState({ station: door }, '');
    else if (at.current === 'hall') window.history.pushState({ station: door }, '');
    at.current = door;
    setView(door);
  }, []);

  const arrived = useRef(false);
  useEffect(() => {
    const path = window.location.pathname;
    const onPop = () => {
      if (window.location.pathname !== path) return;
      // A station opened by its address from a page of ours has no mark: a window over it taking
      // its own step back (#1555) lands there, and the station stays.
      if (!marked() && new URLSearchParams(window.location.search).has('open')) return;
      at.current = doors.find((d) => d === marked()) ?? 'hall';
      setView(at.current);
    };
    window.addEventListener('popstate', onPop);
    // Once: StrictMode runs effects twice, and a second back() would leave the hall.
    if (!arrived.current) {
      arrived.current = true;
      const { pathname, search } = window.location;
      // A station's entry met as the page shows the hall (a reload): back to the hall's own.
      if (marked() && opened === 'hall') window.history.back();
      else if (!marked() && opened !== 'hall' && nothingOfOursBefore()) {
        window.history.replaceState(null, '', pathname);
        window.history.pushState({ station: opened }, '', pathname + search);
      }
    }
    return () => window.removeEventListener('popstate', onPop);
  }, [doors, opened]);

  return { view, show, room, setRoom, left };
}
