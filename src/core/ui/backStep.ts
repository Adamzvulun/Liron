// The browser’s Back closes what is open over a page (#1387, #1407). Each open window has one history
// entry of its own at the same address, marked with how deep it lies; after any change the history
// is brought to as many of those entries as there are windows open. So a window closed any other
// way, a reload, or a Forward onto a left entry leaves no dead step.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { hearFirst } from '../router.ts';

const MARK = 'wmStep';
const depth = () => Number((window.history.state as Record<string, unknown> | null)?.[MARK]) || 0;
/** Without the hash, which may be dropped while a window is open. */
const page = () => window.location.pathname + window.location.search;

/** Asked on Back, with the press’s time: true keeps the window open. */
type Stays = (at: number) => boolean;
const open: { at: string; stays: Stays }[] = [];
// Our own step is under way: nothing else may step until it lands.
let moving = false;
let ahead = false;
let lost: ReturnType<typeof setTimeout>;
const leaving: (() => void)[] = [];

/** Steps back that many entries; forward when it is less than none. */
function back(steps: number) {
  moving = true;
  ahead = steps < 0;
  // shortcut: a step with no entry to go to says nothing, so it is given up on after a second.
  lost = setTimeout(arrived, 1000, false);
  window.history.go(-steps);
}

function sync() {
  if (moving) return;
  const at = depth();
  if (at > open.length) back(at - open.length);
  else
    for (let n = at + 1; n <= open.length; n++)
      window.history.pushState({ ...(window.history.state as object), [MARK]: n }, '');
}
// After the whole change on the page: one window for another, or mounted twice (StrictMode).
const soon = () => void Promise.resolve().then(sync);

/** Our own step has `landed`, or is given up on. */
function arrived(landed: boolean) {
  clearTimeout(lost);
  moving = false;
  // Leaving: whoever left closes by its `after`, so nothing is stepped for it again.
  if (leaving.length) {
    if (depth()) back(depth());
    // A task later, so that this event is over before `after` goes on to another page.
    else setTimeout(() => leaving.splice(0).forEach((after) => after()));
  }
  // A second Back got in ahead of the step forward: forward again.
  else if (landed && ahead && depth() < open.length) back(depth() - open.length);
  else sync();
}

hearFirst((e) => {
  if (moving) return arrived(true);
  const top = open.at(-1);
  if (top && depth() < open.length) {
    // A window that agrees to close is gone after this, and `soon` settles the rest. One that
    // refuses is stepped forward to, never pushed for again: Chrome’s own Back skips the entries of
    // a page that pushes with no tap behind it (as Leaving.tsx does).
    if (page() === top.at && top.stays(e.timeStamp)) back(depth() - open.length);
  } else if (depth() > open.length) sync();
});

/** Counts a window as open until the returned call. */
export function openStep(stays: Stays) {
  const step = { at: page(), stays };
  open.push(step);
  soon();
  return () => {
    open.splice(open.indexOf(step), 1);
    soon();
  };
}

/** Takes the entries out ahead of leaving the page, then `after`. */
export function dropBackStep(after: () => void) {
  if (!moving) {
    if (!depth()) return after();
    back(depth());
  }
  leaving.push(after);
}

/** While mounted, Back asks `stays` first; a window that agrees closes itself in it. */
export function useBackStep(stays: Stays) {
  const latest = useRef(stays);
  useEffect(() => {
    latest.current = stays;
  });
  // Layout: counted as the page changes, not after it is drawn, so a step back is asked for at once.
  useLayoutEffect(() => openStep((at) => latest.current(at)), []);
}

/** For a page that can hold windows: an entry left by a reload is taken out as it shows. */
export function useBackTidy() {
  useEffect(soon, []);
}
